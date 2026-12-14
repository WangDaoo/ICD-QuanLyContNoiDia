import { randomUUID } from 'node:crypto';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { getPaginationMeta } from '../../../common/dto/pagination-query.dto';
import { Prisma, ServiceOrder, ServiceOrderStatus } from '../../../generated/prisma/client';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { CONTAINER_EVENT_TYPES } from '../../containers/constants/container-event-types.constants';
import { ContainerEventService } from '../../containers/services/container-event.service';
import { BILLING_ERROR_CODES } from '../constants/billing-error-codes.constants';
import { CancelServiceOrderDto } from '../dto/cancel-service-order.dto';
import { CreateServiceOrderDto } from '../dto/create-service-order.dto';
import { PreviewBillingDto } from '../dto/preview-billing.dto';
import { QueryServiceOrdersDto } from '../dto/query-service-orders.dto';
import { ServiceOrderPolicy } from '../policies/service-order.policy';
import { BillingCalculationService } from './billing-calculation.service';
import { lockBillingOrder, lockBillingVisit } from '../utils/billing-lock.util';

@Injectable()
export class ServiceOrderService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly calculationService: BillingCalculationService,
    private readonly policy: ServiceOrderPolicy,
    private readonly eventService: ContainerEventService,
  ) {}

  async previewBilling(dto: PreviewBillingDto, actor: AuthenticatedUser) {
    return this.calculationService.calculateBilling(
      dto.containerVisitId,
      dto.asOfDate,
      dto.tariffId,
      actor,
    );
  }

  async createDraftOrder(
    dto: CreateServiceOrderDto,
    actor: AuthenticatedUser,
  ): Promise<ServiceOrder> {
    return this.prisma.$transaction(
      async (tx) => {
        await lockBillingVisit(tx, dto.containerVisitId, actor.icdId);
        const existingOrders = await tx.serviceOrder.findMany({
          where: {
            containerVisitId: dto.containerVisitId,
            status: {
              in: [
                ServiceOrderStatus.DRAFT,
                ServiceOrderStatus.CONFIRMED,
                ServiceOrderStatus.INVOICED,
              ],
            },
          },
          include: {
            invoices: true,
          },
        });

        const draftOrder = existingOrders.find((o) => o.status === ServiceOrderStatus.DRAFT);
        this.policy.assertNoExistingDraft(draftOrder ?? null);

        const confirmedOrder = existingOrders.find(
          (o) => o.status === ServiceOrderStatus.CONFIRMED,
        );
        if (confirmedOrder) {
          throw new BadRequestException({
            code: BILLING_ERROR_CODES.PREVIOUS_ORDER_PENDING_INVOICE,
            message: `Previous service order ${confirmedOrder.orderNumber} is CONFIRMED and awaiting invoice issuance before a new order can be created.`,
          });
        }

        const unpaidInvoicedOrder = existingOrders.find((o) => {
          if (o.status !== ServiceOrderStatus.INVOICED) return false;
          const activeInv = (o.invoices as { status: string }[] | undefined)
            ?.find((inv) => inv.status !== 'VOID');
          return !activeInv || activeInv.status !== 'PAID';
        });
        if (unpaidInvoicedOrder) {
          throw new BadRequestException({
            code: BILLING_ERROR_CODES.PREVIOUS_ORDER_PENDING_INVOICE,
            message: `Previous service order ${unpaidInvoicedOrder.orderNumber} has an unpaid or partially paid invoice. Full payment is required before supplemental billing.`,
          });
        }

        const calcResult = await this.calculationService.calculateBilling(
          dto.containerVisitId,
          dto.asOfDate,
          dto.tariffId,
          actor,
          undefined,
          tx,
        );

        const orderNumber = await this.generateOrderNumber();

        const order = await tx.serviceOrder.create({
          data: {
            icdId: actor.icdId,
            orderNumber,
            containerVisitId: calcResult.containerVisitId,
            consigneeId: calcResult.consigneeId,
            tariffId: calcResult.tariffId,
            status: ServiceOrderStatus.DRAFT,
            subtotalAmount: calcResult.subtotalAmount,
            vatRate: calcResult.vatRate,
            vatAmount: calcResult.vatAmount,
            totalAmount: calcResult.totalAmount,
            currency: calcResult.currency,
            asOfDate: calcResult.asOfDate,
            createdById: actor.id,
            notes: dto.notes,
            items: {
              create: calcResult.items.map((item) => ({
                serviceTypeId: item.serviceTypeId,
                tariffRuleId: item.tariffRuleId,
                sourceType: item.sourceType,
                sourceId: item.sourceId,
                quantity: item.quantity,
                unit: item.unit,
                unitPrice: item.unitPrice,
                amount: item.amount,
                description: item.description,
              })),
            },
          },
          include: {
            items: {
              include: {
                serviceType: true,
              },
            },
            consignee: true,
            tariff: true,
          },
        });

        await this.eventService.record(tx, {
          containerVisitId: calcResult.containerVisitId,
          eventType: CONTAINER_EVENT_TYPES.SERVICE_ORDER_CREATED,
          actorUserId: actor.id,
          referenceType: 'ServiceOrder',
          referenceId: order.id,
          metadataJson: {
            orderNumber: order.orderNumber,
            totalAmount: Number(order.totalAmount),
            itemCount: order.items ? order.items.length : 0,
          },
          note: `Created draft service order ${order.orderNumber}`,
        });

        return order;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  async recalculateDraftOrder(orderId: string, actor: AuthenticatedUser): Promise<ServiceOrder> {
    return this.prisma.$transaction(
      async (tx) => {
        const order = await lockBillingOrder(tx, orderId, actor.icdId);

        this.policy.assertCanModify(order);

        const calcResult = await this.calculationService.calculateBilling(
          order.containerVisitId,
          new Date(),
          order.tariffId,
          actor,
          order.id,
          tx,
        );

        // Remove old items
        await tx.serviceOrderItem.deleteMany({
          where: { serviceOrderId: order.id },
        });

        // Update order and recreate items
        const updatedOrder = await tx.serviceOrder.update({
          where: { id: order.id },
          data: {
            subtotalAmount: calcResult.subtotalAmount,
            vatRate: calcResult.vatRate,
            vatAmount: calcResult.vatAmount,
            totalAmount: calcResult.totalAmount,
            asOfDate: calcResult.asOfDate,
            items: {
              create: calcResult.items.map((item) => ({
                serviceTypeId: item.serviceTypeId,
                tariffRuleId: item.tariffRuleId,
                sourceType: item.sourceType,
                sourceId: item.sourceId,
                quantity: item.quantity,
                unit: item.unit,
                unitPrice: item.unitPrice,
                amount: item.amount,
                description: item.description,
              })),
            },
          },
          include: {
            items: {
              include: {
                serviceType: true,
              },
            },
            consignee: true,
            tariff: true,
          },
        });

        await this.eventService.record(tx, {
          containerVisitId: order.containerVisitId,
          eventType: CONTAINER_EVENT_TYPES.SERVICE_ORDER_RECALCULATED,
          actorUserId: actor.id,
          referenceType: 'ServiceOrder',
          referenceId: order.id,
          metadataJson: {
            orderNumber: order.orderNumber,
            totalAmount: Number(updatedOrder.totalAmount),
            itemCount: updatedOrder.items ? updatedOrder.items.length : 0,
          },
          note: `Recalculated draft service order ${order.orderNumber}`,
        });

        return updatedOrder;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  async confirmOrder(orderId: string, actor: AuthenticatedUser): Promise<ServiceOrder> {
    return this.prisma.$transaction(
      async (tx) => {
        const order = await lockBillingOrder(tx, orderId, actor.icdId);
        this.policy.assertCanConfirm(order);
        const confirmedOrder = await tx.serviceOrder.update({
          where: { id: order.id },
          data: {
            status: ServiceOrderStatus.CONFIRMED,
            confirmedAt: new Date(),
            confirmedById: actor.id,
          },
          include: {
            items: {
              include: {
                serviceType: true,
              },
            },
            consignee: true,
            tariff: true,
          },
        });

        await this.eventService.record(tx, {
          containerVisitId: order.containerVisitId,
          eventType: CONTAINER_EVENT_TYPES.SERVICE_ORDER_CONFIRMED,
          actorUserId: actor.id,
          referenceType: 'ServiceOrder',
          referenceId: order.id,
          metadataJson: {
            orderNumber: order.orderNumber,
            totalAmount: Number(confirmedOrder.totalAmount),
          },
          note: `Confirmed service order ${order.orderNumber}`,
        });

        return confirmedOrder;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  async cancelOrder(
    orderId: string,
    dto: CancelServiceOrderDto,
    actor: AuthenticatedUser,
  ): Promise<ServiceOrder> {
    return this.prisma.$transaction(
      async (tx) => {
        const order = await lockBillingOrder(tx, orderId, actor.icdId);
        this.policy.assertCanTransition(order.status, ServiceOrderStatus.CANCELLED);
        const cancelledOrder = await tx.serviceOrder.update({
          where: { id: order.id },
          data: {
            status: ServiceOrderStatus.CANCELLED,
            cancelledAt: new Date(),
            cancelledById: actor.id,
            cancelReason: dto.reason,
          },
          include: {
            items: {
              include: {
                serviceType: true,
              },
            },
            consignee: true,
            tariff: true,
          },
        });

        await this.eventService.record(tx, {
          containerVisitId: order.containerVisitId,
          eventType: CONTAINER_EVENT_TYPES.SERVICE_ORDER_CANCELLED,
          actorUserId: actor.id,
          referenceType: 'ServiceOrder',
          referenceId: order.id,
          metadataJson: {
            orderNumber: order.orderNumber,
            cancelReason: dto.reason,
          },
          note: `Cancelled service order ${order.orderNumber}: ${dto.reason}`,
        });

        return cancelledOrder;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  async findServiceOrders(dto: QueryServiceOrdersDto, actor: AuthenticatedUser) {
    const where = {
      containerVisit: {
        icdId: actor.icdId,
        ...(dto.containerVisitId ? { id: dto.containerVisitId } : {}),
      },
      ...(dto.consigneeId ? { consigneeId: dto.consigneeId } : {}),
      ...(dto.status ? { status: dto.status } : {}),
      ...(dto.keyword
        ? {
            OR: [
              { orderNumber: { contains: dto.keyword } },
              {
                containerVisit: {
                  container: {
                    containerNumber: { contains: dto.keyword },
                  },
                },
              },
            ],
          }
        : {}),
    };
    const page = dto.page ?? 1;
    const pageSize = dto.pageSize ?? 20;
    const [total, items] = await Promise.all([
      this.prisma.serviceOrder.count({ where }),
      this.prisma.serviceOrder.findMany({
        where,
        include: {
          containerVisit: {
            include: {
              container: true,
            },
          },
          consignee: true,
          tariff: true,
          items: {
            include: {
              serviceType: true,
            },
          },
          createdByUser: {
            select: { id: true, name: true, email: true },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return {
      data: items,
      meta: getPaginationMeta(page, pageSize, total),
    };
  }

  async findServiceOrderById(id: string, actor: AuthenticatedUser) {
    const order = await this.prisma.serviceOrder.findFirst({
      where: {
        id,
        containerVisit: {
          icdId: actor.icdId,
        },
      },
      include: {
        containerVisit: {
          include: {
            container: true,
          },
        },
        consignee: true,
        tariff: {
          include: {
            rules: {
              include: {
                serviceType: true,
              },
            },
          },
        },
        items: {
          include: {
            serviceType: true,
          },
        },
        createdByUser: {
          select: { id: true, name: true, email: true },
        },
        confirmedByUser: {
          select: { id: true, name: true, email: true },
        },
        cancelledByUser: {
          select: { id: true, name: true, email: true },
        },
      },
    });

    if (!order) {
      throw new NotFoundException({
        code: BILLING_ERROR_CODES.SERVICE_ORDER_NOT_FOUND,
        message: `Service order ${id} not found`,
      });
    }

    return order;
  }

  private async generateOrderNumber(): Promise<string> {
    const datePrefix = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const randomSuffix = randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase();
    return `SO-${datePrefix}-${randomSuffix}`;
  }
}
