// src/modules/yard/inventory/yard-inventory-status.spec.ts
import { ContainerRepairStatus } from '../../../generated/prisma/client';
import {
  classifyInventoryRow,
  compareInventoryRows,
  computeDwellDays,
  type InventoryClassificationInput,
  type InventorySortable,
} from './yard-inventory-status';
import type { YardInventorySortField } from './yard-inventory.types';

const READY_INPUT: InventoryClassificationInput = {
  activeHoldCount: 0,
  openTroubleCaseCount: 0,
  hasLocation: true,
  openInspectionCount: 0,
  repairStatus: null,
  pendingMovementCount: 0,
};

describe('classifyInventoryRow', () => {
  it('returns READY when nothing blocks or waits on the container', () => {
    expect(classifyInventoryRow(READY_INPUT)).toBe('READY');
  });

  it('returns HOLD for an active hold (operational or unresolved inspection hold)', () => {
    expect(classifyInventoryRow({ ...READY_INPUT, activeHoldCount: 1 })).toBe('HOLD');
  });

  it('returns HOLD for an open trouble case', () => {
    expect(classifyInventoryRow({ ...READY_INPUT, openTroubleCaseCount: 1 })).toBe('HOLD');
  });

  it('lets HOLD win over AWAITING_SLOT', () => {
    expect(classifyInventoryRow({ ...READY_INPUT, activeHoldCount: 1, hasLocation: false })).toBe('HOLD');
  });

  it('returns AWAITING_SLOT when there is no open location', () => {
    expect(classifyInventoryRow({ ...READY_INPUT, hasLocation: false })).toBe('AWAITING_SLOT');
  });

  it('lets AWAITING_SLOT win over ATTENTION', () => {
    expect(classifyInventoryRow({ ...READY_INPUT, hasLocation: false, openInspectionCount: 1 })).toBe(
      'AWAITING_SLOT',
    );
  });

  const attentionCases: Array<[string, Partial<InventoryClassificationInput>]> = [
    ['an open inspection', { openInspectionCount: 1 }],
    ['a pending movement', { pendingMovementCount: 1 }],
    ['a pending repair', { repairStatus: ContainerRepairStatus.PENDING }],
    ['a repair in progress', { repairStatus: ContainerRepairStatus.IN_PROGRESS }],
  ];

  it.each(attentionCases)('returns ATTENTION for %s', (_label, patch) => {
    expect(classifyInventoryRow({ ...READY_INPUT, ...patch })).toBe('ATTENTION');
  });

  it('ignores finished or cancelled repairs', () => {
    expect(classifyInventoryRow({ ...READY_INPUT, repairStatus: ContainerRepairStatus.COMPLETED })).toBe('READY');
    expect(classifyInventoryRow({ ...READY_INPUT, repairStatus: ContainerRepairStatus.CANCELLED })).toBe('READY');
  });
});

describe('computeDwellDays', () => {
  const now = new Date('2026-12-10T12:00:00.000Z');

  it('returns 0 when gateInAt is null', () => {
    expect(computeDwellDays(null, now)).toBe(0);
  });

  it('returns 0 for less than one day', () => {
    expect(computeDwellDays(new Date('2026-12-10T00:00:00.000Z'), now)).toBe(0);
  });

  it('returns 1 for exactly one day', () => {
    expect(computeDwellDays(new Date('2026-12-09T12:00:00.000Z'), now)).toBe(1);
  });

  it('rounds partial days down', () => {
    expect(computeDwellDays(new Date('2026-12-08T12:00:01.000Z'), now)).toBe(1);
  });
});

describe('compareInventoryRows', () => {
  function row(
    containerNumber: string,
    dwellDays: number,
    location: [blockCode: string, bayNo: string, rowNo: string, tierNo: string] | null = null,
  ): InventorySortable {
    return {
      containerNumber,
      dwellDays,
      location: location
        ? { blockCode: location[0], bayNo: location[1], rowNo: location[2], tierNo: location[3] }
        : null,
    };
  }

  function order(rows: InventorySortable[], sortBy: YardInventorySortField, sortOrder: 'asc' | 'desc'): string[] {
    return [...rows]
      .sort((a, b) => compareInventoryRows(a, b, sortBy, sortOrder))
      .map((item) => item.containerNumber);
  }

  const located = [
    row('C1', 1, ['A', '10', '01', '1']),
    row('C2', 1, ['A', '2', '01', '1']),
    row('C3', 1),
    row('C4', 1, ['B', '1', '01', '1']),
  ];

  it('sorts locations ascending with numeric comparison and keeps awaiting rows last', () => {
    expect(order(located, 'location', 'asc')).toEqual(['C2', 'C1', 'C4', 'C3']);
  });

  it('keeps awaiting rows last when sorting locations descending', () => {
    expect(order(located, 'location', 'desc')).toEqual(['C4', 'C1', 'C2', 'C3']);
  });

  it('breaks location ties by container number ascending', () => {
    const tied = [row('MSKU2', 1, ['A', '1', '1', '1']), row('MSKU1', 1, ['A', '1', '1', '1'])];
    expect(order(tied, 'location', 'desc')).toEqual(['MSKU1', 'MSKU2']);
  });

  it('sorts dwell days descending and breaks ties by container number ascending', () => {
    const rows = [row('MSKU2', 5), row('MSKU1', 5), row('MSKU3', 9)];
    expect(order(rows, 'dwellDays', 'desc')).toEqual(['MSKU3', 'MSKU1', 'MSKU2']);
  });

  it('sorts container numbers in both directions', () => {
    const rows = [row('TGHU1', 0), row('CAIU1', 0), row('MSKU1', 0)];
    expect(order(rows, 'containerNumber', 'asc')).toEqual(['CAIU1', 'MSKU1', 'TGHU1']);
    expect(order(rows, 'containerNumber', 'desc')).toEqual(['TGHU1', 'MSKU1', 'CAIU1']);
  });
});
