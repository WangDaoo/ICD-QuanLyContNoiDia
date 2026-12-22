import type { ContainerInspection, ContainerVisit, YardBlock, YardSlot } from '../../types';
import { vietnamDateTimeInput, vietnamDateTimeToIso } from '../../lib/time';
import { baysSpanned, nextBaySlot } from './yard-model';

export type YardOperationAction = 'MOVE' | 'BOOKING' | 'INSPECTION';
export type BookingCompletion = {
  actualPackages?: number;
  actualWeightKg?: number;
  conditionNotes?: string;
};

export function canWriteYardOperation(
  permissions: string[] | undefined,
  action: YardOperationAction,
): boolean {
  const permission = { MOVE: 'yard.move', BOOKING: 'yard.booking', INSPECTION: 'yard.inspect' }[
    action
  ];
  return !!permissions?.some((code) => code === '*' || code === permission);
}

export function formatLocalDateTime(date = new Date()): string {
  return vietnamDateTimeInput(date.getTime());
}

export function parseLocalDateTime(value: string): { iso?: string; error?: string } {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))
    return { error: 'Vui lòng nhập ngày giờ dự kiến hợp lệ.' };
  const iso = vietnamDateTimeToIso(value);
  return iso ? { iso } : { error: 'Ngày giờ dự kiến không hợp lệ.' };
}

export function parseBookingSchedule(formData: FormData): { iso?: string; error?: string } {
  const scheduledAt = formData.get('scheduledAt');
  return parseLocalDateTime(typeof scheduledAt === 'string' ? scheduledAt : '');
}

export function parseBookingCompletion(
  packages: string,
  weight: string,
  notes: string,
): { values?: BookingCompletion; error?: string } {
  const packageText = packages.trim();
  const weightText = weight.trim();
  if (packageText && (!/^\d+$/.test(packageText) || !Number.isSafeInteger(Number(packageText)))) {
    return { error: 'Số kiện thực tế phải là số nguyên không âm.' };
  }
  if (
    weightText &&
    (!/^\d+(?:\.\d{1,3})?$/.test(weightText) || !Number.isFinite(Number(weightText)))
  ) {
    return { error: 'Trọng lượng thực tế phải là số không âm, tối đa 3 chữ số thập phân.' };
  }
  return {
    values: {
      actualPackages: packageText ? Number(packageText) : undefined,
      actualWeightKg: weightText ? Number(weightText) : undefined,
      conditionNotes: notes.trim() || undefined,
    },
  };
}

export function findMovementDestinations(
  slots: YardSlot[],
  blocks: YardBlock[],
  visit?: ContainerVisit,
): YardSlot[] {
  // Taken only by the container being moved still counts as free, as the backend ignores it.
  const freeForVisit = (slot: YardSlot | undefined) =>
    !!slot &&
    slot.operational &&
    (!slot.occupiedByContainerId || slot.occupiedByContainerId === visit?.id) &&
    (!slot.coveredBy || slot.coveredBy.visitId === visit?.id);
  const span = visit ? baysSpanned(visit.containerType) : 1;
  return slots.filter((slot) => {
    if (!slot.operational || !blocks.some((block) => block.blockCode === slot.blockCode && block.operational))
      return false;
    // Allow bay phụ của chính container đang di chuyển (self-cover), loại bay phụ của container khác.
    const isOccupiedByOther =
      slot.occupiedByContainerId && slot.occupiedByContainerId !== visit?.id;
    if (isOccupiedByOther) return false;
    // Display ISO types and manifest weight cannot replace the backend's canonical
    // type and effective reception weight when validating a destination.
    if (visit && slot.slotCode === visit.currentLocation) return false;
    // A 40/45ft container also takes the next bay on the same row and tier, as the backend footprint does.
    return span === 1 || freeForVisit(nextBaySlot(slots, slot));
  });
}

/** Who and when to show for an inspection: the requester until a result is recorded, then the inspector. */
export function inspectionActivity(record: ContainerInspection): { by?: string; label: string; at?: string } {
  if (record.status === 'COMPLETED') return { by: record.inspectorName, label: 'Hoàn tất', at: record.inspectedAt };
  const by = record.requestedByName ? `Tạo bởi ${record.requestedByName}` : undefined;
  return record.status === 'IN_PROGRESS'
    ? { by, label: 'Bắt đầu', at: record.startedAt }
    : { by, label: 'Tạo lúc', at: record.requestedAt };
}

export function validateInspectionResult(
  result: 'PASS' | 'FAIL' | 'HOLD',
  notes: string,
): string | undefined {
  return result !== 'PASS' && !notes.trim()
    ? 'Vui lòng nhập ghi chú khi kết quả là FAIL hoặc HOLD.'
    : undefined;
}
