import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ContainerVisitStatus, Prisma } from '../../../generated/prisma/client';
import { BILLING_ERROR_CODES } from '../constants/billing-error-codes.constants';

export async function lockBillingVisit(
  tx: Prisma.TransactionClient,
  visitId: string,
  icdId: string,
) {
  // Use the same visit lock as gate-out before touching any billing rows.
  await tx.$queryRaw(
    Prisma.sql`SELECT id FROM container_visit WHERE id = ${visitId} AND icd_id = ${icdId} FOR UPDATE`,
  );
  const visit = await tx.containerVisit.findFirst({
    where: { id: visitId, icdId },
    select: { id: true, state: true },
  });
  if (!visit) {
    throw new NotFoundException({
      code: BILLING_ERROR_CODES.CONTAINER_NOT_BILLABLE,
      message: 'Không tìm thấy lượt container.',
    });
  }
  if (
    visit.state === ContainerVisitStatus.EXITED ||
    visit.state === ContainerVisitStatus.CANCELLED
  ) {
    throw new BadRequestException({
      code: BILLING_ERROR_CODES.CONTAINER_NOT_BILLABLE,
      message: 'Không thể thay đổi tính phí cho lượt container đã kết thúc.',
    });
  }
}

export async function lockBillingOrder(
  tx: Prisma.TransactionClient,
  orderId: string,
  icdId: string,
) {
  const missing = () =>
    new NotFoundException({
      code: BILLING_ERROR_CODES.SERVICE_ORDER_NOT_FOUND,
      message: 'Không tìm thấy đơn dịch vụ.',
    });
  // Discovery only: READ COMMITTED ensures the authoritative read after locking is fresh.
  const identity = await tx.serviceOrder.findFirst({
    where: { id: orderId, icdId, containerVisit: { icdId } },
    select: { containerVisitId: true },
  });
  if (!identity) throw missing();
  await lockBillingVisit(tx, identity.containerVisitId, icdId);
  await tx.$queryRaw(
    Prisma.sql`SELECT id FROM service_order WHERE id = ${orderId} AND icd_id = ${icdId} FOR UPDATE`,
  );
  const order = await tx.serviceOrder.findFirst({
    where: { id: orderId, icdId, containerVisitId: identity.containerVisitId },
    include: { items: true },
  });
  if (!order) throw missing();
  return order;
}
