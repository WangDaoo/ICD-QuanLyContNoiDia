// apps/api/src/common/utils/status-counts.util.spec.ts
import { toStatusCounts } from './status-counts.util';

const STATUSES = ['SCHEDULED', 'ARRIVED', 'COMPLETED'] as const;

describe('toStatusCounts', () => {
  it('fills missing statuses with zero and sums ALL', () => {
    expect(
      toStatusCounts(STATUSES, [
        { status: 'SCHEDULED', _count: { _all: 2 } },
        { status: 'COMPLETED', _count: { _all: 5 } },
      ]),
    ).toEqual({ ALL: 7, SCHEDULED: 2, ARRIVED: 0, COMPLETED: 5 });
  });

  it('returns zeros when there are no groups', () => {
    expect(toStatusCounts(STATUSES, [])).toEqual({ ALL: 0, SCHEDULED: 0, ARRIVED: 0, COMPLETED: 0 });
  });

  it('ignores statuses outside the list', () => {
    expect(
      toStatusCounts(STATUSES, [
        { status: 'GHOST', _count: { _all: 9 } },
        { status: 'ARRIVED', _count: { _all: 1 } },
      ]),
    ).toEqual({ ALL: 1, SCHEDULED: 0, ARRIVED: 1, COMPLETED: 0 });
  });
});
