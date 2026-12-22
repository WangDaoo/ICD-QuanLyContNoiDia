// apps/api/src/modules/gate-pass/services/gate-pass-list.service.spec.ts
import { GatePassStatus } from '../../../generated/prisma/client';
import { GATE_PASS_LIST_SELECT, GatePassListService } from './gate-pass-list.service';

const row = {
  id: 'gp-1',
  code: 'GP-2026-0001',
  status: 'ACTIVE',
  containerVisitId: 'visit-1',
  issuedAt: new Date('2026-12-12T01:00:00.000Z'),
  expiresAt: new Date('2026-12-13T01:00:00.000Z'),
  usedAt: null,
  vehiclePlate: '51C-12345',
  receiverName: 'Nguyễn An',
  receiverIdNumber: '079000000001',
  containerVisit: { id: 'visit-1', container: { containerNumber: 'MSCU1234567', size: 'SIZE_40', type: 'DRY' } },
  issuedByUser: { id: 'user-1', name: 'Gate' },
};

const now = new Date('2026-12-22T03:00:00.000Z');

function setup({ overdueActive = 0 } = {}) {
  const gatePass = {
    // Lần đếm có `expiresAt.lte` là số phiếu ACTIVE đã quá hạn; lần còn lại là tổng của trang.
    count: jest.fn(async (args: { where: { expiresAt?: { lte?: Date } } }) =>
      args.where.expiresAt?.lte ? overdueActive : 2,
    ),
    findMany: jest.fn(async () => [row]),
    groupBy: jest.fn(async () => [
      { status: 'ACTIVE', _count: { _all: 2 } },
      { status: 'USED', _count: { _all: 3 } },
    ]),
  };
  const service = new GatePassListService({ gatePass } as never);
  return { service, gatePass };
}

describe('GatePassListService.findAll', () => {
  it('scopes to the ICD and counts tabs over the filters without status', async () => {
    const { service, gatePass } = setup();

    const result = await service.findAll('icd-1', { status: GatePassStatus.ACTIVE, containerNumber: 'MSCU' }, now);

    expect(result.meta).toEqual({
      page: 1,
      pageSize: 50,
      total: 2,
      totalPages: 1,
      statusCounts: { ALL: 5, ACTIVE: 2, EXPIRED: 0, USED: 3, CANCELLED: 0 },
    });
    const scoped = { icdId: 'icd-1', container: { containerNumber: { contains: 'MSCU' } } };
    expect(gatePass.count).toHaveBeenCalledWith({
      where: { containerVisit: scoped, status: 'ACTIVE', expiresAt: { gt: now } },
    });
    expect(gatePass.groupBy).toHaveBeenCalledWith({
      by: ['status'],
      where: { containerVisit: scoped },
      _count: { _all: true },
    });
  });

  it('counts ACTIVE passes past their expiry under EXPIRED, as the table labels them', async () => {
    const { service, gatePass } = setup({ overdueActive: 1 });

    const result = await service.findAll('icd-1', {}, now);

    expect(result.meta.statusCounts).toEqual({ ALL: 5, ACTIVE: 1, EXPIRED: 1, USED: 3, CANCELLED: 0 });
    expect(gatePass.count).toHaveBeenCalledWith({
      where: { containerVisit: { icdId: 'icd-1' }, status: 'ACTIVE', expiresAt: { lte: now } },
    });
  });

  it('selects explicit columns without the QR token hash', async () => {
    const { service, gatePass } = setup();

    const result = await service.findAll('icd-1');

    expect(gatePass.findMany).toHaveBeenCalledWith({
      where: { containerVisit: { icdId: 'icd-1' } },
      skip: 0,
      take: 50,
      orderBy: [{ issuedAt: 'desc' }, { id: 'desc' }],
      select: GATE_PASS_LIST_SELECT,
    });
    expect(Object.keys(GATE_PASS_LIST_SELECT)).not.toContain('qrTokenHash');
    expect(JSON.stringify(GATE_PASS_LIST_SELECT)).not.toContain('qrToken');
    expect(result.data).toEqual([row]);
  });

  it('pages and sorts by a whitelisted column', async () => {
    const { service, gatePass } = setup();

    await service.findAll('icd-1', { page: 3, pageSize: 20, sortBy: 'expiresAt', sortOrder: 'asc' });

    expect(gatePass.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 40, take: 20, orderBy: [{ expiresAt: 'asc' }, { id: 'asc' }] }),
    );
  });
});
