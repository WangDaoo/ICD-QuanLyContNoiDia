import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import {
  NotificationChannel,
  NotificationDeliveryStatus,
  NotificationDevicePlatform,
  NotificationProvider,
  NotificationType,
  Prisma,
} from '../../../generated/prisma/client';
import { BaseNotificationEvent } from '../interfaces/notification-event.interface';
import { shipmentEmailRecipients } from './shipment-email-recipients';

@Injectable()
export class NotificationTriggerService {
  private readonly logger = new Logger(NotificationTriggerService.name);

  constructor(
    private readonly prisma: PrismaService,
  ) {}

  async emitNotification(event: BaseNotificationEvent): Promise<string | null> {
    try {
      return await this.prisma.$transaction(tx => this.enqueueNotification(tx, event));
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      const stack = err instanceof Error ? err.stack : undefined;
      this.logger.error(
        `Failed to emit notification for dedupeKey ${event.dedupeKey}: ${errMsg}`,
        stack,
      );
      return null;
    }
  }

  private async enqueueNotification(tx: Prisma.TransactionClient, event: BaseNotificationEvent) {
    // Check dedupe key first
    const existing = await tx.notification.findUnique({
      where: { dedupeKey: event.dedupeKey },
    });

    if (existing) {
      this.logger.debug(`Notification with dedupeKey ${event.dedupeKey} already exists. Skipping.`);
      return existing.id;
    }

    // Create notification
    const notification = await tx.notification.create({
      data: {
        icdId: event.icdId,
        recipientUserId: event.recipientUserId,
        recipientEmail: event.recipientEmail,
        type: event.type,
        title: event.title,
        body: event.body,
        deepLink: event.deepLink,
        sourceType: event.sourceType,
        sourceId: event.sourceId,
        dedupeKey: event.dedupeKey,
        dataJson: (event.dataJson as Prisma.InputJsonValue) || undefined,
      },
    });

    // Materialize email delivery if recipientEmail provided
    if (event.recipientEmail) {
      const deliveryKey = `EMAIL:${notification.id}:${event.recipientEmail}`;
      await tx.notificationDelivery.upsert({
        where: { deliveryKey },
        create: {
          notificationId: notification.id,
          channel: NotificationChannel.EMAIL,
          provider: NotificationProvider.SMTP,
          status: NotificationDeliveryStatus.PENDING,
          deliveryKey,
        },
        update: {},
      });
    }

    // Materialize push deliveries if recipientUserId provided
    if (event.recipientUserId) {
      const devices = await tx.notificationDevice.findMany({
        where: {
          userId: event.recipientUserId,
          active: true,
        },
      });

      for (const device of devices) {
        const deliveryKey = `PUSH:${notification.id}:${device.id}`;
        const provider =
          device.platform === NotificationDevicePlatform.IOS
            ? NotificationProvider.APNS
            : NotificationProvider.FCM;

        await tx.notificationDelivery.upsert({
          where: { deliveryKey },
          create: {
            notificationId: notification.id,
            deviceId: device.id,
            channel: NotificationChannel.PUSH,
            provider,
            status: NotificationDeliveryStatus.PENDING,
            deliveryKey,
          },
          update: {},
        });
      }
    }

    return notification.id;
  }

  async triggerGateOutNotification(params: {
    icdId: string;
    containerVisitId: string;
    containerNo: string;
    consigneeEmail?: string;
    agentEmail?: string;
    userId?: string;
  }, tx?: Prisma.TransactionClient) {
    const { icdId, containerVisitId, containerNo, consigneeEmail, agentEmail, userId } = params;

    const event: BaseNotificationEvent = {
      type: NotificationType.GATE_OUT_COMPLETED,
      icdId,
      title: `Container ${containerNo} Gate-Out Completed`,
      body: `Container ${containerNo} has successfully gated out of ICD.`,
      deepLink: `/containers/${containerVisitId}`,
      sourceType: 'ContainerVisit',
      sourceId: containerVisitId,
      dedupeKey: `GATE_OUT:${containerVisitId}`,
      dataJson: { containerNo, containerVisitId },
    };
    const enqueue = async (client: Prisma.TransactionClient) => {
      if (userId) await this.enqueueNotification(client, { ...event, recipientUserId: userId });
      for (const recipient of shipmentEmailRecipients(consigneeEmail, agentEmail)) {
        await this.enqueueNotification(client, {
          ...event,
          recipientEmail: recipient.email,
          dedupeKey: `${event.dedupeKey}:${recipient.role}`,
        });
      }
    };
    return tx ? enqueue(tx) : this.prisma.$transaction(enqueue);
  }

  async triggerInspectionHoldNotification(params: {
    icdId: string;
    inspectionId: string;
    containerNo: string;
    inspectorUserId?: string;
    reason?: string;
  }) {
    const { icdId, inspectionId, containerNo, inspectorUserId, reason } = params;

    return this.emitNotification({
      type: NotificationType.INSPECTION_HOLD,
      icdId,
      recipientUserId: inspectorUserId,
      title: `Giám định HOLD: Container ${containerNo}`,
      body: `Container ${containerNo} có kết quả giám định HOLD.${reason ? ` Lý do: ${reason}` : ''}`,
      deepLink: `/inspections/${inspectionId}`,
      sourceType: 'ContainerInspection',
      sourceId: inspectionId,
      dedupeKey: `INSPECTION_HOLD:${inspectionId}:USER:${inspectorUserId ?? 'unassigned'}`,
      dataJson: { containerNo, inspectionId, reason },
    });
  }

  async triggerGateInWorkQueueNotification(params: {
    icdId: string;
    containerVisitId: string;
    containerNo: string;
    operatorUserId: string;
    slotLocation?: string;
  }) {
    const { icdId, containerVisitId, containerNo, operatorUserId, slotLocation } = params;

    return this.emitNotification({
      type: NotificationType.WORK_QUEUE_GATE_IN,
      icdId,
      recipientUserId: operatorUserId,
      title: `Việc nhận cổng mới: ${containerNo}`,
      body: `Container ${containerNo} đã đến cổng, đang chờ tiếp nhận.${slotLocation ? ` Vị trí gợi ý: ${slotLocation}` : ''}`,
      deepLink: `/tasks/gate-in/${containerVisitId}`,
      sourceType: 'ContainerVisit',
      sourceId: containerVisitId,
      dedupeKey: `WORK_QUEUE_GATE_IN:${containerVisitId}:${operatorUserId}`,
      dataJson: { containerNo, containerVisitId, slotLocation },
    });
  }
}
