import type { YardInventoryLocation, YardInventoryRow, YardInventorySummary } from '../../types';

// Dữ liệu mẫu dùng chung cho test lưới Tồn bãi. Không import file này từ mã chạy thật.
export const inventoryLocation: YardInventoryLocation = {
  slotId: 's1',
  blockCode: 'A',
  zoneId: null,
  bayNo: '03',
  rowNo: '01',
  tierNo: '2',
  slotCode: 'A-01-03-2',
  since: '2026-12-01T03:00:00.000Z',
};

export function inventoryRow(overrides: Partial<YardInventoryRow> = {}): YardInventoryRow {
  return {
    visitId: 'v1',
    containerNumber: 'MSCU1234567',
    isoCode: '22G1',
    size: 'SIZE_20',
    type: 'DRY',
    fullEmptyStatus: 'FULL',
    category: 'IMPORT',
    shippingLine: { id: 'sl1', scacCode: 'MSCU', name: 'MSC' },
    consignee: null,
    location: inventoryLocation,
    gateInAt: '2026-12-01T03:00:00.000Z',
    dwellDays: 9,
    freeDaysLimit: 7,
    isOverstay: true,
    holds: [],
    openInspection: null,
    repairStatus: null,
    pendingMovement: null,
    pendingWorkCount: 0,
    hasOpenTroubleCase: false,
    workflowStage: 'IN_YARD',
    priorityFlag: false,
    rowStatus: 'READY',
    ...overrides,
  };
}

export const inventorySummary: YardInventorySummary = {
  inYard: 3,
  capacity: 20,
  occupied: 2,
  utilizationPct: 10,
  onHold: 1,
  overstay: 1,
  awaitingSlot: 1,
  pendingTasks: 2,
};
