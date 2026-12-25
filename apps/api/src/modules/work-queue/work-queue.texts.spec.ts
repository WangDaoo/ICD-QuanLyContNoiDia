import { WorkQueueService } from './work-queue.service';
import { WorkQueueUrgencyService } from './work-queue-urgency.service';
import { checkpointCodeLabel } from './work-queue-texts';
import type { PrismaService } from '../../database/prisma.service';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.types';

// Operators read these titles and descriptions on the web and mobile work queues.
describe('WorkQueueService task texts', () => {
  const at = new Date('2026-12-13T14:24:12.145Z'); // 21:24 13/12/2026 in Vietnam
  const container = { containerNumber: 'DMOU0310000' };
  const visit = { id: 'visit-1', container };

  function queue(prismaParts: Record<string, unknown>, permissionCodes: string[]) {
    const prisma = { icdSetting: { findUnique: jest.fn().mockResolvedValue(null) }, ...prismaParts };
    const service = new WorkQueueService(prisma as unknown as PrismaService, new WorkQueueUrgencyService());
    const actor = { icdId: 'icd-1', roleCodes: ['ADMIN'], permissionCodes } as AuthenticatedUser;
    return service.getWorkQueue(actor, { page: 1, pageSize: 50, sortOrder: 'desc' }).then((result) => result.data);
  }

  it('does not claim that no exit appointment was booked when it may only be past its slot', () => {
    expect(checkpointCodeLabel('OUTBOUND_APPOINTMENT_MISSING')).toBe('Chưa có lịch hẹn xe ra còn hiệu lực');
  });

  it('shows the gate-in arrival time as Vietnam local time', async () => {
    const truck = {
      id: 'truck-1', vehiclePlate: '51D-DEMO31', driverName: 'Tài xế', visitCode: 'TV-1',
      arrivedAt: at, createdAt: at,
      containers: [{ containerVisit: { ...visit, state: 'AUTHORIZED', reception: null } }],
    };
    const [task] = await queue({ truckVisit: { findMany: jest.fn().mockResolvedValue([truck]) } }, ['gate_in.create']);
    expect(task?.title).toBe('Tiếp nhận cổng cho container DMOU0310000');
    expect(task?.description).toBe('Xe 51D-DEMO31 đã đến cổng lúc 21:24 13/12/2026. Cần hoàn tất tiếp nhận hạ bãi/nhập cổng.');
  });

  it('names the gate-out task in Vietnamese and shows the pass expiry as local time', async () => {
    const pass = {
      id: 'gp-1', code: 'GP-0001', containerVisitId: visit.id, containerVisit: visit,
      receiverName: 'Người nhận', vehiclePlate: '51D-77120', expiresAt: at, issuedAt: at,
    };
    const [task] = await queue({ gatePass: { findMany: jest.fn().mockResolvedValue([pass]) } }, ['gate_pass.use']);
    expect(task?.title).toBe('Xác nhận ra cổng cho container DMOU0310000');
    expect(task?.description).toBe('Phiếu ra cổng GP-0001 còn hiệu lực đến 21:24 13/12/2026. Cần quét mã và xác nhận xe ra cổng.');
  });

  it('names the blocked checkpoint and its stage in Vietnamese', async () => {
    const troubleCase = {
      id: 'tc-1', containerVisitId: visit.id, containerVisit: visit, stage: 'GATE_IN',
      checkpointCode: 'APPOINTMENT_MISSING', overridable: true, openedAt: at,
    };
    const [task] = await queue({ troubleCase: { findMany: jest.fn().mockResolvedValue([troubleCase]) } }, ['trouble_gate.override']);
    expect(task?.title).toBe('Xử lý sự cố chốt chặn: Chưa có lịch hẹn xe');
    expect(task?.description).toBe('Container DMOU0310000 bị chặn tại chốt Vào cổng. Cần xem xét và xử lý.');
  });

  it('calls a draft service order "đơn dịch vụ" in the billing task', async () => {
    const order = { id: 'so-1', orderNumber: 'SO-0001', containerVisitId: visit.id, containerVisit: visit, createdAt: at };
    const [task] = await queue({ serviceOrder: { findMany: jest.fn().mockResolvedValue([order]) } }, ['billing.read']);
    expect(task?.title).toBe('Xác nhận đơn dịch vụ SO-0001');
    expect(task?.description).toBe('Đơn dịch vụ SO-0001 cho container DMOU0310000 đang ở trạng thái nháp. Cần hoàn tất tính cước.');
  });

  it('shows yard operation statuses in Vietnamese', async () => {
    const row = {
      id: 'op-1', containerVisitId: visit.id, containerVisit: visit, status: 'PENDING', reason: null,
      inspectionType: 'SURVEY', bookingType: 'STUFFING', createdAt: at, scheduledAt: at,
    };
    const tasks = await queue(
      {
        yardMovement: { findMany: jest.fn().mockResolvedValue([row]) },
        containerInspection: { findMany: jest.fn().mockResolvedValue([row]) },
        inYardBooking: { findMany: jest.fn().mockResolvedValue([row]) },
      },
      ['yard.move', 'yard.inspect', 'yard.booking'],
    );
    expect(tasks.map((task) => task.description).sort()).toEqual([
      'Giám định container DMOU0310000 (SURVEY) - Trạng thái: Chờ thực hiện.',
      'Đóng hàng tại bãi cho container DMOU0310000 - Trạng thái: Chờ thực hiện.',
      'Đảo chuyển container DMOU0310000 - Trạng thái: Chờ thực hiện. Lý do: N/A.',
    ].sort());
  });
});
