import { ContainersService } from './containers.service';
import {
  ContainerSize,
  ContainerType,
  ContainerVisitStatus,
  Prisma,
} from '../../generated/prisma/client';
import type { PrismaService } from '../../database/prisma.service';
import type { CreateContainerVisitDto } from './dtos/create-container-visit.dto';
import type { UpdateContainerVisitDto } from './dtos/update-container-visit.dto';

const input: CreateContainerVisitDto = {
  containerNumber: 'CSQU3054383',
  isoCode: '45R1',
  size: ContainerSize.SIZE_40,
  type: ContainerType.REEFER,
};

function fixture(options: { active?: boolean; foreignDocument?: boolean } = {}) {
  const master = {
    id: 'container-1',
    containerNumber: input.containerNumber,
    isoCode: '22G1',
    size: ContainerSize.SIZE_20,
    type: ContainerType.DRY,
  };
  const visit = {
    id: 'visit-1',
    icdId: 'site-a',
    containerId: master.id,
    state: ContainerVisitStatus.PENDING,
    manifestId: 'manifest-a',
    masterBlId: 'mbl-a',
    houseBlId: 'hbl-a',
    consigneeId: 'customer-a',
  };
  const hbl = {
    id: 'hbl-a',
    masterBlId: 'mbl-a',
    consigneeId: 'customer-a',
    masterBl: {
      id: 'mbl-a',
      manifestId: 'manifest-a',
      manifest: { icdId: options.foreignDocument ? 'site-b' : 'site-a' },
    },
  };
  const db = {
    $queryRaw: jest.fn(async () => [{ id: master.id }]),
    container: {
      upsert: jest.fn(async ({ update }: { update: Partial<typeof master> }) => {
        Object.assign(master, update);
        return master;
      }),
      update: jest.fn(async ({ data }: { data: Partial<typeof master> }) => {
        Object.assign(master, data);
        return master;
      }),
    },
    houseBl: {
      findUnique: jest.fn(async () => hbl),
      findFirst: jest.fn(async () => (options.foreignDocument ? null : hbl)),
    },
    masterBl: {
      findFirst: jest.fn(async () => ({
        id: 'mbl-a',
        manifestId: 'manifest-a',
        manifest: { icdId: 'site-a' },
      })),
    },
    manifest: { findFirst: jest.fn(async () => ({ id: 'manifest-a', icdId: 'site-a' })) },
    consignee: { findUnique: jest.fn(async () => ({ id: 'customer-a' })) },
    containerVisit: {
      findFirst: jest.fn(async ({ where }: { where: { id?: string } }) =>
        where.id ? { ...visit } : options.active ? { ...visit } : null,
      ),
      create: jest.fn(async ({ data }: { data: object }) => ({ ...visit, ...data })),
      update: jest.fn(async ({ data }: { data: object }) => {
        // Prisma treats undefined as omission, unlike a plain object spread.
        Object.assign(
          visit,
          Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined)),
        );
        return { ...visit };
      }),
    },
    containerEvent: { create: jest.fn() },
  };
  const prisma = {
    ...db,
    $transaction: jest.fn(async (run: (tx: typeof db) => Promise<unknown>) => run(db)),
  };
  return {
    service: new ContainersService(prisma as unknown as PrismaService),
    db,
    master,
    visit,
    prisma,
  };
}

describe('container registration and document integrity', () => {
  const uniqueError = (meta: Record<string, unknown>) =>
    new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002',
      clientVersion: 'test',
      meta,
    });

  it.each([
    { target: ['containerNumber'] },
    { target: ['container_number'] },
    { target: 'container_container_number_key' },
    {
      driverAdapterError: {
        cause: {
          kind: 'UniqueConstraintViolation',
          constraint: { index: 'container_container_number_key' },
        },
      },
    },
  ])(
    'rechecks the winning active visit after a concurrent container-number insertion: %j',
    async (meta) => {
      const f = fixture({ active: true });
      f.db.container.upsert.mockRejectedValueOnce(uniqueError(meta));
      await expect(f.service.createVisit('site-a', 'user-a', input)).rejects.toMatchObject({
        response: { code: 'CONTAINER_ACTIVE_VISIT_EXISTS' },
      });
      expect(f.prisma.$transaction).toHaveBeenCalledTimes(2);
      expect(f.db.container.upsert).toHaveBeenCalledTimes(2);
      expect(f.db.$queryRaw).toHaveBeenCalledTimes(1);
      expect(f.db.container.update).not.toHaveBeenCalled();
      expect(f.db.containerVisit.create).not.toHaveBeenCalled();
    },
  );

  it.each([
    { target: ['id'] },
    { target: ['containerNumber', 'id'] },
    { target: 'other_unique_key' },
    {
      driverAdapterError: {
        cause: { kind: 'UniqueConstraintViolation', constraint: { index: 'PRIMARY' } },
      },
    },
  ])('preserves unrelated unique errors without retrying or masking them: %j', async (meta) => {
    const f = fixture();
    const error = uniqueError(meta);
    f.db.container.upsert.mockRejectedValueOnce(error);
    await expect(f.service.createVisit('site-a', 'user-a', input)).rejects.toBe(error);
    expect(f.prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('bounds the container-number race retry to one new transaction', async () => {
    const f = fixture();
    const error = uniqueError({ target: ['containerNumber'] });
    f.db.container.upsert.mockRejectedValue(error);
    await expect(f.service.createVisit('site-a', 'user-a', input)).rejects.toBe(error);
    expect(f.prisma.$transaction).toHaveBeenCalledTimes(2);
  });

  it('rejects an active duplicate without altering physical container specifications', async () => {
    const f = fixture({ active: true });
    await expect(f.service.createVisit('site-a', 'user-a', input)).rejects.toMatchObject({
      status: 400,
    });
    expect(f.master).toMatchObject({
      isoCode: '22G1',
      size: ContainerSize.SIZE_20,
      type: ContainerType.DRY,
    });
    expect(f.db.containerVisit.create).not.toHaveBeenCalled();
  });

  it('rejects a House BL belonging to another ICD before registering a visit', async () => {
    const f = fixture({ foreignDocument: true });
    await expect(
      f.service.createVisit('site-a', 'user-a', { ...input, houseBlId: 'hbl-b' }),
    ).rejects.toMatchObject({ status: 404 });
    expect(f.db.container.upsert).not.toHaveBeenCalled();
    expect(f.db.containerVisit.create).not.toHaveBeenCalled();
  });

  it.each([
    { manifestId: 'manifest-other' },
    { masterBlId: 'mbl-other' },
    { consigneeId: 'customer-other' },
  ])('rejects a document chain inconsistent with the House BL: %j', async (mismatch) => {
    const f = fixture();
    await expect(
      f.service.createVisit('site-a', 'user-a', { ...input, houseBlId: 'hbl-a', ...mismatch }),
    ).rejects.toMatchObject({ status: 400 });
    expect(f.db.containerVisit.create).not.toHaveBeenCalled();
  });

  it('derives canonical parent and consignee IDs from a valid House BL', async () => {
    const f = fixture();
    const result = await f.service.createVisit('site-a', 'user-a', {
      ...input,
      houseBlId: 'hbl-a',
    });
    expect(result).toMatchObject({
      manifestId: 'manifest-a',
      masterBlId: 'mbl-a',
      consigneeId: 'customer-a',
    });
  });

  it('rejects changing only a parent while retaining an inconsistent existing House BL', async () => {
    const f = fixture();
    await expect(
      f.service.updateVisit('site-a', 'visit-1', 'user-a', { manifestId: 'manifest-other' }),
    ).rejects.toMatchObject({ status: 400 });
    expect(f.db.containerVisit.update).not.toHaveBeenCalled();
  });

  it('rejects a foreign House BL on update too', async () => {
    const f = fixture({ foreignDocument: true });
    await expect(
      f.service.updateVisit('site-a', 'visit-1', 'user-a', { houseBlId: 'hbl-b' }),
    ).rejects.toMatchObject({ status: 404 });
    expect(f.db.containerVisit.update).not.toHaveBeenCalled();
  });

  it('rejects unlinking an HBL while changing only manifest to one inconsistent with the retained MBL', async () => {
    const f = fixture();
    await expect(
      f.service.updateVisit('site-a', 'visit-1', 'user-a', {
        houseBlId: null,
        manifestId: 'manifest-b',
      } as unknown as UpdateContainerVisitDto),
    ).rejects.toMatchObject({ response: { code: 'CONTAINER_DOCUMENT_CHAIN_MISMATCH' } });
    expect(f.db.containerVisit.update).not.toHaveBeenCalled();
    expect(f.visit.masterBlId).toBe('mbl-a');
    expect(f.visit.manifestId).toBe('manifest-a');
  });

  it('retains and validates existing parent documents and consignee when only unlinking the HBL', async () => {
    const f = fixture();
    const result = await f.service.updateVisit('site-a', 'visit-1', 'user-a', {
      houseBlId: null,
    } as unknown as UpdateContainerVisitDto);
    expect(result).toMatchObject({
      houseBlId: null,
      masterBlId: 'mbl-a',
      manifestId: 'manifest-a',
      consigneeId: 'customer-a',
    });
    expect(f.db.masterBl.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'mbl-a', manifest: { icdId: 'site-a' } } }),
    );
  });

  it('derives the new manifest when replacing an MBL on a visit without an HBL', async () => {
    const f = fixture();
    f.visit.houseBlId = null as unknown as string;
    f.db.masterBl.findFirst.mockResolvedValue({
      id: 'mbl-b',
      manifestId: 'manifest-b',
      manifest: { icdId: 'site-a' },
    });
    const result = await f.service.updateVisit('site-a', 'visit-1', 'user-a', {
      masterBlId: 'mbl-b',
    });
    expect(result).toMatchObject({
      houseBlId: null,
      masterBlId: 'mbl-b',
      manifestId: 'manifest-b',
      consigneeId: 'customer-a',
    });
  });

  it('allows explicitly clearing the entire document chain', async () => {
    const f = fixture();
    const result = await f.service.updateVisit('site-a', 'visit-1', 'user-a', {
      houseBlId: null,
      masterBlId: null,
      manifestId: null,
      consigneeId: null,
    } as unknown as UpdateContainerVisitDto);
    expect(result).toMatchObject({
      houseBlId: null,
      masterBlId: null,
      manifestId: null,
      consigneeId: null,
    });
  });
});
