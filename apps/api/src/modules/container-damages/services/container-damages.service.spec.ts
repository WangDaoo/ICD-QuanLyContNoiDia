import { NotFoundException } from '@nestjs/common';
import { ContainerDamagesService } from './container-damages.service';
import { DamageFace } from '../../../generated/prisma/client';
import type { PrismaService } from '../../../database/prisma.service';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';

const actor: AuthenticatedUser = {
  id: 'user-1',
  icdId: 'site-1',
  sessionId: 'sess-1',
  name: 'Tester',
  email: 'test@test.com',
  roleCodes: ['YARD_STAFF'],
  permissionCodes: ['yard.inspect'],
  consigneeId: null,
};

const mockDamage = {
  id: 'damage-1',
  containerVisitId: 'visit-1',
  eirRecordId: 'eir-1',
  face: DamageFace.ROOF,
  damageType: null,
  repairMethod: null,
  cedexComponent: 'PW',
  cedexDamageCode: 'BU',
  cedexRepairCode: 'WE',
  position: null,
  severity: 3,
  photoUrl: null,
  notes: null,
  recordedAt: new Date('2026-01-01T00:00:00Z'),
  recordedById: 'user-1',
  recordedBy: { id: 'user-1', name: 'Tester' },
  eir: { id: 'eir-1', eirType: 'GATE_IN' },
  containerVisit: { container: { containerNumber: 'CONT1234567' } },
};

function buildPrisma() {
  return {
    containerVisit: {
      findFirst: jest.fn().mockResolvedValue({ id: 'visit-1' }),
    },
    eirRecord: {
      findFirst: jest.fn().mockResolvedValue({ id: 'eir-1', containerVisitId: 'visit-1', siteId: 'site-1' }),
    },
    containerDamage: {
      create: jest.fn().mockResolvedValue(mockDamage),
      findFirst: jest.fn().mockResolvedValue(mockDamage),
      findMany: jest.fn().mockResolvedValue([mockDamage]),
      count: jest.fn().mockResolvedValue(1),
    },
  };
}

describe('ContainerDamagesService.create', () => {
  it('creates a damage record and returns it', async () => {
    const prisma = buildPrisma();
    const service = new ContainerDamagesService(prisma as unknown as PrismaService);

    const result = await service.create(
      {
        containerVisitId: 'visit-1',
        face: DamageFace.ROOF,
        eirRecordId: 'eir-1',
        cedexComponent: 'PW',
        cedexDamageCode: 'BU',
        cedexRepairCode: 'WE',
        severity: 3,
      },
      actor,
    );

    expect(result.id).toBe('damage-1');
    expect(prisma.containerDamage.create).toHaveBeenCalled();
  });

  it('throws NotFoundException when visit not found', async () => {
    const prisma = buildPrisma();
    (prisma.containerVisit.findFirst as jest.Mock).mockResolvedValue(null);
    const service = new ContainerDamagesService(prisma as unknown as PrismaService);

    await expect(
      service.create({ containerVisitId: 'nonexistent', face: DamageFace.ROOF }, actor),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('ContainerDamagesService.findAll', () => {
  it('returns paginated damage list', async () => {
    const prisma = buildPrisma();
    const service = new ContainerDamagesService(prisma as unknown as PrismaService);

    const result = await service.findAll({ page: 1, pageSize: 20 }, actor);

    expect(result.data).toHaveLength(1);
    expect(result.meta.total).toBe(1);
  });
});

describe('ContainerDamagesService.findById', () => {
  it('throws NotFoundException for unknown id', async () => {
    const prisma = buildPrisma();
    (prisma.containerDamage.findFirst as jest.Mock).mockResolvedValue(null);
    const service = new ContainerDamagesService(prisma as unknown as PrismaService);

    await expect(service.findById('nonexistent', actor)).rejects.toBeInstanceOf(NotFoundException);
  });
});
