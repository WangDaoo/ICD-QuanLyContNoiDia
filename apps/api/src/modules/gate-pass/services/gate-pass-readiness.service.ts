import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { PERMISSION_CODES } from '../../../common/constants/permission-codes.constants';
import { CheckpointStage, ContainerVisitStatus, Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { BillingReadinessService } from '../../billing/services/billing-readiness.service';
import { OperationalHoldReadService } from '../../operational-holds/services/operational-hold-read.service';
import { CHECKPOINT_CODES } from '../../workflow/constants/checkpoint-codes.constants';
import { CheckpointService } from '../../workflow/services/checkpoint.service';
import type { CheckpointEvaluation, CheckpointResult } from '../../workflow/types/checkpoint.types';
import { YardReadinessService } from '../../yard/services/yard-readiness.service';
import {
  GATE_PASS_BLOCKER_CODES,
  GatePassBlockerCode,
} from '../constants/gate-pass-blocker-codes.constants';
import { GATE_PASS_ERROR_CODES } from '../constants/gate-pass-error-codes.constants';

export type GatePassReadinessMode = 'ISSUE' | 'GATE_OUT';

export interface GatePassReadinessOptions {
  /** Kết quả chốt GATE_PASS mà caller đã có (vd. từ `verifyInTx`); có thì không đánh giá lại. */
  checkpointEvaluation?: CheckpointEvaluation;
}

/** Chốt GATE_PASS không đạt → blocker tương ứng của readiness. */
const CHECKPOINT_BLOCKERS: Partial<Record<string, GatePassBlockerCode>> = {
  [CHECKPOINT_CODES.REPAIR_PENDING]: GATE_PASS_BLOCKER_CODES.REPAIR_PENDING,
  [CHECKPOINT_CODES.RELEASE_ORDER_MISSING]: GATE_PASS_BLOCKER_CODES.RELEASE_ORDER_MISSING,
  [CHECKPOINT_CODES.OUTBOUND_APPOINTMENT_MISSING]: GATE_PASS_BLOCKER_CODES.OUTBOUND_APPOINTMENT_MISSING,
};

export interface GatePassReadinessResult {
  containerVisitId: string;
  ready: boolean;
  isReady: boolean;
  blockers: GatePassBlockerCode[];
  details: {
    containerStatus: ContainerVisitStatus;
    yardLocation: { id: string; yardSlotId: string } | null;
    activeOperations: {
      movementCount: number;
      inspectionCount: number;
      bookingCount: number;
      hasActiveOperations: boolean;
    };
    inspectionHoldCount: number;
    activeHolds: {
      id: string;
      holdType: string;
      reason: string;
      placedAt: Date;
    }[];
    billing: {
      hasNoOrders: boolean;
      pendingOrders: {
        id?: string;
        orderNumber?: string;
        status: string;
      }[];
      unpaidInvoices: {
        id?: string;
        invoiceNo?: string;
        status: string;
        totalAmount?: number;
        paidAmount?: number;
        outstandingAmount?: number;
      }[];
      unbilledServicesCount: number;
      billingConfigMissing: boolean;
    };
    /** Kết quả chốt GATE_PASS (chỉ mode ISSUE); rỗng nếu không đánh giá. */
    checkpoints: CheckpointResult[];
  };
}

@Injectable()
export class GatePassReadinessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly yardReadinessService: YardReadinessService,
    private readonly operationalHoldReadService: OperationalHoldReadService,
    private readonly billingReadinessService: BillingReadinessService,
    @Optional() private readonly checkpointService?: CheckpointService,
  ) {}

  async checkWithDb(
    tx: Prisma.TransactionClient,
    visitId: string,
    icdId: string,
    mode: GatePassReadinessMode = 'GATE_OUT',
  ): Promise<GatePassReadinessResult> {
    const actor: AuthenticatedUser = {
      id: 'system',
      sessionId: 'system-session',
      icdId,
      name: 'System',
      email: 'system@icd.local',
      roleCodes: [],
      permissionCodes: [],
      consigneeId: null,
    };
    return this.evaluateReadiness(visitId, actor, mode, tx);
  }

  async evaluateReadiness(
    visitId: string,
    actor: AuthenticatedUser,
    mode: GatePassReadinessMode = 'ISSUE',
    clientTx?: Prisma.TransactionClient,
    options: GatePassReadinessOptions = {},
  ): Promise<GatePassReadinessResult> {
    const db = clientTx ?? this.prisma;

    const visit = await db.containerVisit.findFirst({
      where: {
        id: visitId,
        icdId: actor.icdId,
      },
      select: {
        id: true,
        state: true,
      },
    });

    if (!visit) {
      throw new NotFoundException({
        code: GATE_PASS_ERROR_CODES.CONTAINER_VISIT_NOT_FOUND,
        message: 'Không tìm thấy Container Visit.',
      });
    }

    const [yardData, activeHolds, billingData] = await Promise.all([
      this.yardReadinessService.checkWithDb(db, visit.id),
      this.operationalHoldReadService.findActiveWithDb(db, visit.id),
      this.billingReadinessService.checkWithDb(db as Prisma.TransactionClient, visit.id, actor),
    ]);

    const blockers: GatePassBlockerCode[] = [];

    // 1. Container state blocker
    if (mode === 'ISSUE') {
      if (visit.state !== ContainerVisitStatus.IN_YARD) {
        blockers.push(GATE_PASS_BLOCKER_CODES.CONTAINER_NOT_IN_YARD);
      }
    } else if (mode === 'GATE_OUT') {
      if (visit.state !== ContainerVisitStatus.GATE_PASS_ISSUED) {
        blockers.push(GATE_PASS_BLOCKER_CODES.CONTAINER_NOT_IN_YARD);
      }
    }

    // 2. Yard Position blocker
    if (!yardData.currentLocation) {
      blockers.push(GATE_PASS_BLOCKER_CODES.NO_YARD_POSITION);
    }

    // 3. Yard Active Operations blocker
    if (yardData.activeOperations.hasActiveOperations) {
      blockers.push(GATE_PASS_BLOCKER_CODES.ACTIVE_YARD_OPERATION);
    }

    // 4. Inspection Hold blocker
    if (yardData.inspectionHoldCount > 0) {
      blockers.push(GATE_PASS_BLOCKER_CODES.INSPECTION_HOLD);
    }

    // 5. Operational Hold blocker
    if (activeHolds.length > 0) {
      blockers.push(GATE_PASS_BLOCKER_CODES.OPERATIONAL_HOLD);
    }

    // 6. Billing blockers
    if (billingData.hasNoOrders) {
      blockers.push(GATE_PASS_BLOCKER_CODES.NO_BILLING);
    }

    if (billingData.pendingOrders.length > 0 || billingData.unpaidInvoices.length > 0) {
      blockers.push(GATE_PASS_BLOCKER_CODES.BILLING_INCOMPLETE);
    }

    if (billingData.billingConfigMissing) {
      blockers.push(GATE_PASS_BLOCKER_CODES.BILLING_CONFIGURATION_MISSING);
    }

    if (billingData.unbilledServicesCount > 0) {
      blockers.push(GATE_PASS_BLOCKER_CODES.UNBILLED_SERVICES);
    }

    // 7. Chốt kiểm soát GATE_PASS (luồng ContPark) — chỉ khi phát hành
    const checkpoints =
      mode === 'ISSUE'
        ? await this.evaluateCheckpoints(db as Prisma.TransactionClient, visit.id, actor, options)
        : [];
    for (const result of checkpoints) {
      const blocker = result.status === 'FAIL' ? CHECKPOINT_BLOCKERS[result.code] : undefined;
      if (blocker) blockers.push(blocker);
    }

    const uniqueBlockers = Array.from(new Set(blockers));
    const isReady = uniqueBlockers.length === 0;
    const canReadBilling = actor.permissionCodes.some(permission =>
      permission === PERMISSION_CODES.BILLING_READ || permission === PERMISSION_CODES.BILLING_MANAGE,
    );
    // Project only the response: billing rules above always use the full evaluator result.
    const billingDetails = canReadBilling ? billingData : {
      hasNoOrders: billingData.hasNoOrders,
      pendingOrders: billingData.pendingOrders.map(order => ({ status: order.status })),
      unpaidInvoices: billingData.unpaidInvoices.map(invoice => ({ status: invoice.status })),
      unbilledServicesCount: billingData.unbilledServicesCount,
      billingConfigMissing: billingData.billingConfigMissing,
    };

    return {
      containerVisitId: visit.id,
      ready: isReady,
      isReady,
      blockers: uniqueBlockers,
      details: {
        containerStatus: visit.state,
        yardLocation: yardData.currentLocation,
        activeOperations: yardData.activeOperations,
        inspectionHoldCount: yardData.inspectionHoldCount,
        activeHolds,
        billing: billingDetails,
        checkpoints,
      },
    };
  }

  private async evaluateCheckpoints(
    db: Prisma.TransactionClient,
    visitId: string,
    actor: AuthenticatedUser,
    options: GatePassReadinessOptions,
  ): Promise<CheckpointResult[]> {
    if (options.checkpointEvaluation) return options.checkpointEvaluation.results;
    if (!this.checkpointService) return [];
    const evaluation = await this.checkpointService.evaluate(db, CheckpointStage.GATE_PASS, {
      icdId: actor.icdId,
      containerVisitId: visitId,
      now: new Date(),
    });
    return evaluation.results;
  }
}
