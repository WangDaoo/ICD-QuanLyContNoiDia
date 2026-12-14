import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InvoiceStatus, Prisma, ServiceOrderStatus } from '../../../generated/prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { BILLING_ERROR_CODES } from '../constants/billing-error-codes.constants';

@Injectable()
export class InvoiceVoidService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Void an invoice. Only UNPAID or PARTIALLY_PAID invoices may be voided.
   * Sets voidedAt, voidReason, voidedById and status to VOID within a transaction.
   */
  async voidInvoice(invoiceId: string, reason: string, actor: AuthenticatedUser) {
    if (!reason || reason.trim().length < 3) {
      throw new BadRequestException({
        code: BILLING_ERROR_CODES.INVOICE_INVALID_STATE,
        message: 'Lý do hủy phải có ít nhất 3 ký tự.',
      });
    }

    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // Lock the row
      await tx.$queryRaw(
        Prisma.sql`
          SELECT i.id
          FROM invoice i
          JOIN service_order so ON so.id = i.service_order_id
          WHERE i.id = ${invoiceId}
            AND so.icd_id = ${actor.icdId}
          FOR UPDATE
        `,
      );

      const invoice = await tx.invoice.findFirst({
        where: {
          id: invoiceId,
          serviceOrder: { icdId: actor.icdId },
        },
        include: {
          serviceOrder: { select: { icdId: true } },
          allocations: { select: { id: true }, take: 1 },
        },
      });

      if (!invoice) {
        throw new NotFoundException({
          code: BILLING_ERROR_CODES.INVOICE_NOT_FOUND,
          message: `Không tìm thấy hóa đơn ${invoiceId}.`,
        });
      }

      if (invoice.status === InvoiceStatus.VOID) {
        throw new ConflictException({
          code: BILLING_ERROR_CODES.INVOICE_INVALID_STATE,
          message: 'Hóa đơn đã bị hủy trước đó.',
        });
      }

      if (invoice.status === InvoiceStatus.PAID) {
        throw new BadRequestException({
          code: BILLING_ERROR_CODES.INVOICE_ALREADY_PAID,
          message: 'Không thể hủy hóa đơn đã thanh toán đầy đủ.',
        });
      }

      if (Number(invoice.paidAmount) > 0 || invoice.allocations.length > 0) {
        throw new BadRequestException({
          code: BILLING_ERROR_CODES.INVOICE_HAS_PAYMENTS,
          message:
            'Hóa đơn đã có thanh toán — cần hoàn/hủy phân bổ thanh toán trước khi hủy hóa đơn.',
        });
      }

      const voided = await tx.invoice.update({
        where: { id: invoiceId },
        data: {
          status: InvoiceStatus.VOID,
          voidedAt: new Date(),
          voidReason: reason.trim(),
          voidedById: actor.id,
        },
      });

      // Revert the service order back to CONFIRMED so it can be re-invoiced
      await tx.serviceOrder.update({
        where: { id: invoice.serviceOrderId },
        data: { status: ServiceOrderStatus.CONFIRMED },
      });

      return voided;
    });
  }
}
