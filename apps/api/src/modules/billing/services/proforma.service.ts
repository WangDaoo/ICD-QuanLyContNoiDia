import { Injectable, NotFoundException } from '@nestjs/common';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { PrismaService } from '../../../database/prisma.service';
import { BillingCalculationService } from './billing-calculation.service';

export interface BillingLineItem {
  description: string;
  tariffRuleName: string;
  quantity: number;
  unitRate: number;
  amount: number;
  currency: string;
}

export interface ProformaResult {
  containerVisitId: string;
  amount: number;
  currency: string;
  breakdown: BillingLineItem[];
}

/**
 * ProformaService re-runs billing calculation without persisting.
 * Returns estimated storage and service charges for a container visit.
 */
@Injectable()
export class ProformaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly billingCalculationService: BillingCalculationService,
  ) {}

  /**
   * Look up the invoice's containerVisitId then compute the proforma.
   * Scoped to actor.icdId so cross-site reads are blocked.
   */
  async getProformaForInvoice(invoiceId: string, actor: AuthenticatedUser): Promise<ProformaResult> {
    const inv = await this.prisma.invoice.findFirst({
      where: { id: invoiceId, serviceOrder: { icdId: actor.icdId } },
      include: { serviceOrder: { select: { containerVisitId: true } } },
    });
    if (!inv) {
      throw new NotFoundException({ code: 'INVOICE_NOT_FOUND', message: `Không tìm thấy hóa đơn ${invoiceId}.` });
    }
    return this.getProforma(inv.serviceOrder.containerVisitId, actor);
  }

  async getProforma(containerVisitId: string, actor: AuthenticatedUser): Promise<ProformaResult> {
    const result = await this.billingCalculationService.calculateBilling(
      containerVisitId,
      new Date(),
      undefined,
      actor,
    );

    const breakdown: BillingLineItem[] = result.items.map((item) => ({
      description: item.description,
      tariffRuleName: item.serviceName,
      quantity: item.quantity,
      unitRate: item.unitPrice,
      amount: item.amount,
      currency: result.currency,
    }));

    return {
      containerVisitId,
      amount: result.totalAmount,
      currency: result.currency,
      breakdown,
    };
  }
}
