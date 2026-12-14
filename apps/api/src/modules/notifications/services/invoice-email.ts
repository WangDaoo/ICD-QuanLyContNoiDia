import type { Prisma } from '../../../generated/prisma/client';
import type { InvoiceWithDetails } from '../../billing/mappers/invoice.mapper';
import type { InvoicePdfData } from './invoice-pdf.service';
import { shipmentEmailRecipients } from './shipment-email-recipients';

export function invoicePdfData(invoice: InvoiceWithDetails) {
  const { serviceOrder: order } = invoice;
  return {
    invoiceNumber: invoice.invoiceNo,
    issueDate: invoice.issuedAt.toISOString(),
    ...(invoice.dueAt && { dueDate: invoice.dueAt.toISOString() }),
    customerName: order.consignee.name,
    customerTaxCode: order.consignee.taxCode,
    ...(order.consignee.address && { customerAddress: order.consignee.address }),
    subtotalAmount: order.subtotalAmount.toString(),
    vatAmount: order.vatAmount.toString(),
    totalAmount: invoice.totalAmount.toString(),
    currency: order.currency,
    status: invoice.status,
    items: order.items.map((item) => ({
      description: item.description ?? item.serviceType.name,
      quantity: Number(item.quantity),
      unitPrice: item.unitPrice.toString(),
      amount: item.amount.toString(),
    })),
  } satisfies InvoicePdfData;
}

export async function enqueueInvoiceEmail(
  tx: Prisma.TransactionClient,
  invoice: InvoiceWithDetails,
) {
  const order = invoice.serviceOrder;
  const houseBlId = order.containerVisit.houseBlId;
  const houseBl = houseBlId
    ? await tx.houseBl.findFirst({
        where: { id: houseBlId, consigneeId: order.consigneeId },
        select: { clearingAgent: { select: { email: true, active: true } } },
      })
    : null;
  const agent = houseBl?.clearingAgent;
  const recipients = shipmentEmailRecipients(
    order.consignee.email,
    agent?.active ? agent.email : null,
  );
  if (!recipients.length) return;
  const snapshot = invoicePdfData(invoice);
  for (const recipient of recipients) {
    const suffix = recipient.role === 'AGENT' ? ':AGENT' : '';
    await tx.notification.create({
      data: {
        icdId: invoice.serviceOrder.icdId,
        recipientEmail: recipient.email,
        type: 'INVOICE_EMAIL',
        title: `Hóa đơn ICD ${invoice.invoiceNo}`,
        body: `Hóa đơn ${invoice.invoiceNo} có tổng tiền ${snapshot.totalAmount} ${snapshot.currency}. Vui lòng xem PDF đính kèm.`,
        sourceType: 'Invoice',
        sourceId: invoice.id,
        dedupeKey: `INVOICE_EMAIL:${invoice.id}${suffix}`,
        dataJson: { invoice: snapshot },
        deliveries: {
          create: {
            channel: 'EMAIL',
            provider: 'SMTP',
            status: 'PENDING',
            deliveryKey: `EMAIL:INVOICE:${invoice.id}${suffix}`,
          },
        },
      },
    });
  }
}
