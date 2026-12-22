// apps/api/src/modules/gate-pass/utils/gate-pass-list-query.util.spec.ts
import { GatePassStatus } from '../../../generated/prisma/client';
import { buildGatePassListOrderBy, buildGatePassListWhere } from './gate-pass-list-query.util';

const now = new Date('2026-12-22T03:00:00.000Z');

describe('buildGatePassListWhere', () => {
  it('always scopes to the caller ICD through the container visit', () => {
    expect(buildGatePassListWhere('icd-1', {})).toEqual({ containerVisit: { icdId: 'icd-1' } });
  });

  it('maps every filter', () => {
    expect(
      buildGatePassListWhere('icd-1', {
        status: GatePassStatus.ACTIVE,
        code: ' GP-2026 ',
        containerNumber: 'MSCU',
        vehiclePlate: '51C',
        receiverName: 'An',
        issuedFrom: '2026-12-11T17:00:00.000Z',
        issuedTo: '2026-12-12T16:59:59.999Z',
      }, { now }),
    ).toEqual({
      containerVisit: { icdId: 'icd-1', container: { containerNumber: { contains: 'MSCU' } } },
      status: GatePassStatus.ACTIVE,
      expiresAt: { gt: now },
      code: { contains: 'GP-2026' },
      vehiclePlate: { contains: '51C' },
      receiverName: { contains: 'An' },
      issuedAt: { gte: new Date('2026-12-11T17:00:00.000Z'), lte: new Date('2026-12-12T16:59:59.999Z') },
    });
  });

  it('leaves an ACTIVE pass past its expiry out of the ACTIVE tab', () => {
    expect(buildGatePassListWhere('icd-1', { status: GatePassStatus.ACTIVE }, { now })).toEqual({
      containerVisit: { icdId: 'icd-1' },
      status: GatePassStatus.ACTIVE,
      expiresAt: { gt: now },
    });
  });

  it('lists an ACTIVE pass past its expiry under the EXPIRED tab', () => {
    expect(buildGatePassListWhere('icd-1', { status: GatePassStatus.EXPIRED }, { now })).toEqual({
      containerVisit: { icdId: 'icd-1' },
      OR: [{ status: GatePassStatus.EXPIRED }, { status: GatePassStatus.ACTIVE, expiresAt: { lte: now } }],
    });
  });

  it('drops the status for the tab counts but keeps the ICD scope', () => {
    expect(
      buildGatePassListWhere('icd-1', { status: GatePassStatus.USED, vehiclePlate: '51C' }, { includeStatus: false }),
    ).toEqual({ containerVisit: { icdId: 'icd-1' }, vehiclePlate: { contains: '51C' } });
  });

  it('ignores blank text filters', () => {
    expect(buildGatePassListWhere('icd-1', { code: '  ', containerNumber: '', issuedTo: '2026-12-12T16:59:59.999Z' })).toEqual({
      containerVisit: { icdId: 'icd-1' },
      issuedAt: { lte: new Date('2026-12-12T16:59:59.999Z') },
    });
  });
});

describe('buildGatePassListOrderBy', () => {
  it('defaults to newest issued first', () => {
    expect(buildGatePassListOrderBy({})).toEqual([{ issuedAt: 'desc' }, { id: 'desc' }]);
  });

  it('sorts by a whitelisted field with an id tiebreaker', () => {
    expect(buildGatePassListOrderBy({ sortBy: 'code', sortOrder: 'asc' })).toEqual([{ code: 'asc' }, { id: 'asc' }]);
    expect(buildGatePassListOrderBy({ sortBy: 'usedAt', sortOrder: 'desc' })).toEqual([{ usedAt: 'desc' }, { id: 'desc' }]);
  });
});
