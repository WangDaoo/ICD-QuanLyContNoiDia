import { ConflictException, NotFoundException } from '@nestjs/common';
import { YardZoneType } from '../../../generated/prisma/enums';
import { YardZoneService } from './yard-zone.service';

const actor = { id: 'user-1', icdId: 'site-1' } as never;

function makeZone(overrides: Partial<{ id: string; code: string }> = {}) {
  return {
    id: 'zone-1',
    siteId: 'site-1',
    name: 'Zone A',
    code: 'ZA',
    zoneType: YardZoneType.IMPORT,
    colorHex: null,
    notes: null,
    createdAt: new Date(),
    ...overrides,
  };
}

describe('YardZoneService', () => {
  describe('create', () => {
    it('creates a zone successfully', async () => {
      const zone = makeZone();
      const prisma = {
        yardZone: { create: jest.fn().mockResolvedValue(zone) },
      };
      const service = new YardZoneService(prisma as never);
      const result = await service.create(
        { name: 'Zone A', code: 'ZA', zoneType: YardZoneType.IMPORT },
        actor,
      );
      expect(result.code).toBe('ZA');
    });

    it('throws ConflictException on duplicate code', async () => {
      const prisma = {
        yardZone: {
          create: jest.fn().mockRejectedValue({ code: 'P2002' }),
        },
      };
      const service = new YardZoneService(prisma as never);
      await expect(
        service.create({ name: 'Zone A', code: 'ZA', zoneType: YardZoneType.IMPORT }, actor),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('findById', () => {
    it('throws NotFoundException when zone not in site', async () => {
      const prisma = {
        yardZone: { findFirst: jest.fn().mockResolvedValue(null) },
      };
      const service = new YardZoneService(prisma as never);
      await expect(service.findById('zone-999', actor)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('update', () => {
    it('updates zone name', async () => {
      const zone = makeZone();
      const updated = { ...zone, name: 'Zone Alpha' };
      const prisma = {
        yardZone: {
          findFirst: jest.fn().mockResolvedValue(zone),
          update: jest.fn().mockResolvedValue(updated),
        },
      };
      const service = new YardZoneService(prisma as never);
      const result = await service.update('zone-1', { name: 'Zone Alpha' }, actor);
      expect(result.name).toBe('Zone Alpha');
    });
  });
});
