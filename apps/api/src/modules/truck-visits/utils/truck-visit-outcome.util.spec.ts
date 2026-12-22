import { ContainerVisitStatus } from '../../../generated/prisma/client';
import { resolveTruckVisitOutcome } from './truck-visit-outcome.util';

const { AUTHORIZED, CANCELLED, EXITED, GATE_PASS_ISSUED, IN_YARD, PENDING } = ContainerVisitStatus;

describe('resolveTruckVisitOutcome', () => {
  it('hoàn tất khi mọi container đã Gate-in', () => {
    expect(resolveTruckVisitOutcome([IN_YARD, IN_YARD])).toBe('COMPLETE');
  });

  it('container đã Gate-in rồi đi tiếp (cấp phiếu ra / đã ra) vẫn tính là đã Gate-in', () => {
    expect(resolveTruckVisitOutcome([IN_YARD, GATE_PASS_ISSUED, EXITED])).toBe('COMPLETE');
  });

  it('container bị hủy không còn giữ chuyến xe lại', () => {
    expect(resolveTruckVisitOutcome([IN_YARD, CANCELLED])).toBe('COMPLETE');
  });

  it('hủy chuyến khi mọi container của chuyến đều bị hủy', () => {
    expect(resolveTruckVisitOutcome([CANCELLED, CANCELLED])).toBe('CANCEL');
  });

  it('còn container chờ Gate-in thì chưa kết thúc chuyến', () => {
    expect(resolveTruckVisitOutcome([IN_YARD, AUTHORIZED])).toBeNull();
    expect(resolveTruckVisitOutcome([CANCELLED, AUTHORIZED])).toBeNull();
    expect(resolveTruckVisitOutcome([CANCELLED, PENDING])).toBeNull();
  });

  it('chuyến không có container thì không kết luận gì', () => {
    expect(resolveTruckVisitOutcome([])).toBeNull();
  });
});
