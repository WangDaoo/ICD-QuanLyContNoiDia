import { NotFoundException } from '@nestjs/common';
import { EirService } from './eir.service';
import { EirType, ContainerConditionCode, SealStatus } from '../../../generated/prisma/client';
import type { PrismaService } from '../../../database/prisma.service';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';

const actor: AuthenticatedUser = {
  id: 'user-1',
  icdId: 'site-1',
  sessionId: 'sess-1',
  name: 'Tester',
  email: 'test@test.com',
  roleCodes: ['GATE_STAFF'],
  permissionCodes: ['eir.read', 'eir.create'],
  consigneeId: null,
};

function buildPrisma(overrides: Partial<Record<string, unknown>> = {}) {
  const eirRecord = {
    id: 'eir-1',
    siteId: 'site-1',
    containerVisitId: 'visit-1',
    eirType: EirType.GATE_IN,
    conditionCode: ContainerConditionCode.SOUND,
    sealStatus: SealStatus.NOT_APPLICABLE,
    sealNumber: null,
    overallNotes: null,
    pdfUrl: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    createdById: 'user-1',
    createdBy: { id: 'user-1', name: 'Tester' },
    containerVisit: {
      container: { containerNumber: 'CONT1234567' },
    },
    damages: [],
    _count: { damages: 0 },
  };

  const tx = {
    eirRecord: {
      create: jest.fn().mockResolvedValue(eirRecord),
    },
    containerDamage: {
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    containerReception: {
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
  };

  return {
    containerVisit: {
      findFirst: jest.fn().mockResolvedValue({ id: 'visit-1' }),
    },
    eirRecord: {
      findFirst: jest.fn().mockResolvedValue({
        ...eirRecord,
      }),
      findMany: jest.fn().mockResolvedValue([eirRecord]),
      count: jest.fn().mockResolvedValue(1),
      groupBy: jest.fn().mockResolvedValue([]),
    },
    $transaction: jest.fn(async (cb: (tx: unknown) => unknown) => cb(tx)),
    ...overrides,
  };
}

describe('EirService.createEir', () => {
  it('creates EirRecord and returns detail', async () => {
    const prisma = buildPrisma();
    const service = new EirService(prisma as unknown as PrismaService);

    const result = await service.createEir(
      {
        containerVisitId: 'visit-1',
        eirType: EirType.GATE_IN,
        conditionCode: ContainerConditionCode.SOUND,
        damages: [],
      },
      actor,
    );

    expect(result.id).toBe('eir-1');
    expect(result.eirType).toBe('GATE_IN');
  });

  it('throws NotFoundException when visit not found', async () => {
    const prisma = buildPrisma();
    (prisma.containerVisit.findFirst as jest.Mock).mockResolvedValue(null);
    const service = new EirService(prisma as unknown as PrismaService);

    await expect(
      service.createEir(
        { containerVisitId: 'nonexistent', eirType: EirType.GATE_IN },
        actor,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('EirService.findById', () => {
  it('throws NotFoundException when EIR not found', async () => {
    const prisma = buildPrisma();
    (prisma.eirRecord.findFirst as jest.Mock).mockResolvedValue(null);
    const service = new EirService(prisma as unknown as PrismaService);

    await expect(service.findById('nonexistent', actor)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('returns EIR detail with damages', async () => {
    const prisma = buildPrisma();
    const service = new EirService(prisma as unknown as PrismaService);

    const result = await service.findById('eir-1', actor);
    expect(result.id).toBe('eir-1');
    expect(result.damages).toHaveLength(0);
  });
});

describe('EirService.findAll', () => {
  it('returns paginated EIR list', async () => {
    const prisma = buildPrisma();
    const service = new EirService(prisma as unknown as PrismaService);

    const result = await service.findAll(
      { page: 1, pageSize: 20 },
      actor,
    );

    expect(result.data).toHaveLength(1);
    expect(result.meta.total).toBe(1);
  });
});
