import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import type { PrismaService } from '../../../database/prisma.service';
import { CheckpointStage, ContainerVisitStatus, Prisma } from '../../../generated/prisma/client';
import type { BillingReadinessService } from '../../billing/services/billing-readiness.service';
import type { OperationalHoldReadService } from '../../operational-holds/services/operational-hold-read.service';
import { CHECKPOINT_CODES } from '../../workflow/constants/checkpoint-codes.constants';
import type { CheckpointService } from '../../workflow/services/checkpoint.service';
import type { CheckpointEvaluation, CheckpointResult } from '../../workflow/types/checkpoint.types';
import type { YardReadinessService } from '../../yard/services/yard-readiness.service';
import { GATE_PASS_BLOCKER_CODES } from '../constants/gate-pass-blocker-codes.constants';
import { GatePassReadinessService } from './gate-pass-readiness.service';

function actor(permissionCodes: string[], roleCodes = ['GATE_STAFF']): AuthenticatedUser {
  return {
    id: 'user-1', sessionId: 'session-1', icdId: 'icd-1',
    name: 'Field Operator', email: 'field@icd.local', roleCodes, permissionCodes,
    consigneeId: null,
  };
}

function fixture(
  state: ContainerVisitStatus = ContainerVisitStatus.IN_YARD,
  checkpointService?: { evaluate: jest.Mock },
) {
  const db = { containerVisit: { findFirst: jest.fn().mockResolvedValue({ id: 'visit-1', state }) } };
  const yard = {
    checkWithDb: jest.fn().mockResolvedValue({
      currentLocation: { id: 'location-1', yardSlotId: 'slot-1' },
      activeOperations: { movementCount: 0, inspectionCount: 0, bookingCount: 0, hasActiveOperations: false },
      inspectionHoldCount: 0,
    }),
  };
  const holds = { findActiveWithDb: jest.fn().mockResolvedValue([]) };
  const billingData = {
    hasNoOrders: false,
    pendingOrders: [{ id: 'order-secret', orderNumber: 'SO-SECRET', status: 'DRAFT' }],
    unpaidInvoices: [{
      id: 'invoice-secret', invoiceNo: 'INV-SECRET', status: 'PARTIALLY_PAID',
      totalAmount: 1000000, paidAmount: 300000, outstandingAmount: 700000,
    }],
    unbilledServicesCount: 2,
    billingConfigMissing: false,
  };
  const billing = { checkWithDb: jest.fn().mockResolvedValue(billingData) };
  const service = new GatePassReadinessService(
    db as unknown as PrismaService,
    yard as unknown as YardReadinessService,
    holds as unknown as OperationalHoldReadService,
    billing as unknown as BillingReadinessService,
    checkpointService as unknown as CheckpointService | undefined,
  );
  return { db, billingData, billing, service };
}

describe('Gate-pass readiness billing visibility', () => {
  it.each(['GATE_STAFF', 'YARD_STAFF', 'ADMIN'])('redacts financial records for %s without billing grants while retaining blocker data', async role => {
    const f = fixture();
    const result = await f.service.evaluateReadiness('visit-1', actor(['container.read'], [role]));
    expect(result.details.billing).toEqual({
      hasNoOrders: false,
      pendingOrders: [{ status: 'DRAFT' }],
      unpaidInvoices: [{ status: 'PARTIALLY_PAID' }],
      unbilledServicesCount: 2,
      billingConfigMissing: false,
    });
    expect(result.ready).toBe(false);
    expect(result.isReady).toBe(false);
    expect(result.blockers).toEqual([
      GATE_PASS_BLOCKER_CODES.BILLING_INCOMPLETE,
      GATE_PASS_BLOCKER_CODES.UNBILLED_SERVICES,
    ]);
    expect(f.billingData.unpaidInvoices[0]?.outstandingAmount).toBe(700000);
    expect(f.billingData.pendingOrders[0]?.orderNumber).toBe('SO-SECRET');
  });

  it.each(['billing.read', 'billing.manage'])('preserves full financial detail for an actor granted %s', async permission => {
    const f = fixture();
    const result = await f.service.evaluateReadiness('visit-1', actor([permission]));
    expect(result.details.billing).toEqual(f.billingData);
    expect(result.blockers).toContain(GATE_PASS_BLOCKER_CODES.BILLING_INCOMPLETE);
  });

  it('keeps the gate-out system recheck blocked after redacting its unused financial detail', async () => {
    const f = fixture(ContainerVisitStatus.GATE_PASS_ISSUED);
    const result = await f.service.checkWithDb(f.db as unknown as Prisma.TransactionClient, 'visit-1', 'icd-1');
    expect(result.ready).toBe(false);
    expect(result.blockers).toContain(GATE_PASS_BLOCKER_CODES.BILLING_INCOMPLETE);
    expect(result.details.billing.unpaidInvoices).toEqual([{ status: 'PARTIALLY_PAID' }]);
    expect(f.billing.checkWithDb).toHaveBeenCalledWith(f.db, 'visit-1', expect.objectContaining({ icdId: 'icd-1' }));
  });
});

describe('Gate-pass readiness ContPark checkpoints', () => {
  const repair: CheckpointResult = {
    stage: CheckpointStage.GATE_PASS,
    code: CHECKPOINT_CODES.REPAIR_PENDING,
    status: 'FAIL',
    message: 'Container đang chờ hoặc đang sửa chữa; phải sửa xong mới được xuất.',
    overridable: true,
    troubleCaseId: 'case-1',
  };
  const releaseOrder: CheckpointResult = {
    stage: CheckpointStage.GATE_PASS,
    code: CHECKPOINT_CODES.RELEASE_ORDER_MISSING,
    status: 'OVERRIDDEN',
    message: 'Đã duyệt vượt.',
    overridable: true,
    troubleCaseId: 'case-2',
  };
  const outbound: CheckpointResult = {
    stage: CheckpointStage.GATE_PASS,
    code: CHECKPOINT_CODES.OUTBOUND_APPOINTMENT_MISSING,
    status: 'PASS',
    message: 'Có lịch hẹn lấy hàng.',
    overridable: true,
  };
  const evaluation: CheckpointEvaluation = {
    stage: CheckpointStage.GATE_PASS,
    results: [repair, releaseOrder, outbound],
    matchedAppointmentId: null,
  };

  it('turns failing GATE_PASS checkpoints into blockers and exposes every result', async () => {
    const checkpoints = { evaluate: jest.fn().mockResolvedValue(evaluation) };
    const f = fixture(ContainerVisitStatus.IN_YARD, checkpoints);

    const result = await f.service.evaluateReadiness('visit-1', actor(['billing.read']));

    expect(checkpoints.evaluate).toHaveBeenCalledWith(
      f.db,
      CheckpointStage.GATE_PASS,
      expect.objectContaining({ icdId: 'icd-1', containerVisitId: 'visit-1' }),
    );
    expect(result.blockers).toContain(GATE_PASS_BLOCKER_CODES.REPAIR_PENDING);
    expect(result.blockers).not.toContain(GATE_PASS_BLOCKER_CODES.RELEASE_ORDER_MISSING);
    expect(result.blockers).not.toContain(GATE_PASS_BLOCKER_CODES.OUTBOUND_APPOINTMENT_MISSING);
    expect(result.details.checkpoints).toEqual([repair, releaseOrder, outbound]);
  });

  it('reuses the evaluation handed over by the caller', async () => {
    const checkpoints = { evaluate: jest.fn() };
    const f = fixture(ContainerVisitStatus.IN_YARD, checkpoints);
    const failing: CheckpointEvaluation = { ...evaluation, results: [{ ...outbound, status: 'FAIL' }] };

    const result = await f.service.evaluateReadiness(
      'visit-1',
      actor(['billing.read']),
      'ISSUE',
      f.db as unknown as Prisma.TransactionClient,
      { checkpointEvaluation: failing },
    );

    expect(checkpoints.evaluate).not.toHaveBeenCalled();
    expect(result.blockers).toContain(GATE_PASS_BLOCKER_CODES.OUTBOUND_APPOINTMENT_MISSING);
    expect(result.details.checkpoints).toEqual(failing.results);
  });

  it('does not evaluate GATE_PASS checkpoints for the gate-out recheck', async () => {
    const checkpoints = { evaluate: jest.fn() };
    const f = fixture(ContainerVisitStatus.GATE_PASS_ISSUED, checkpoints);

    const result = await f.service.checkWithDb(f.db as unknown as Prisma.TransactionClient, 'visit-1', 'icd-1');

    expect(checkpoints.evaluate).not.toHaveBeenCalled();
    expect(result.details.checkpoints).toEqual([]);
  });

  it('reports no checkpoints when no CheckpointService is wired', async () => {
    const f = fixture();

    const result = await f.service.evaluateReadiness('visit-1', actor(['billing.read']));

    expect(result.details.checkpoints).toEqual([]);
  });
});
