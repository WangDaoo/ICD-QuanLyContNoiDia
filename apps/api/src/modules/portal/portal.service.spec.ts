import { ForbiddenException } from '@nestjs/common';
import type { PrismaService } from '../../database/prisma.service';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.types';
import type { ReleaseOrderService } from '../release-orders/services/release-order.service';
import { PortalService } from './portal.service';

const consigneeActor = {
  id: 'user-consignee',
  icdId: 'site-1',
  roleCodes: ['CONSIGNEE'],
  consigneeId: 'cons-1',
} as unknown as AuthenticatedUser;

function makeService() {
  const releaseOrderService = {
    create: jest.fn().mockResolvedValue({ id: 'ro-1' }),
  };
  const service = new PortalService(
    {} as PrismaService,
    releaseOrderService as unknown as ReleaseOrderService,
  );
  return { service, releaseOrderService };
}

describe('PortalService.createReleaseOrder', () => {
  it('creates the order as a portal submission', async () => {
    const { service, releaseOrderService } = makeService();
    const dto = { consigneeId: 'cons-1', items: [] };

    const result = await service.createReleaseOrder(dto, consigneeActor);

    expect(releaseOrderService.create).toHaveBeenCalledWith(dto, consigneeActor, {
      createdByPortal: true,
    });
    expect(result).toEqual({ id: 'ro-1' });
  });

  it('rejects an order for another consignee before creating anything', async () => {
    const { service, releaseOrderService } = makeService();

    await expect(
      service.createReleaseOrder({ consigneeId: 'cons-other', items: [] }, consigneeActor),
    ).rejects.toThrow(ForbiddenException);
    expect(releaseOrderService.create).not.toHaveBeenCalled();
  });
});
