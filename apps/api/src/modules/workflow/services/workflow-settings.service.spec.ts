// src/modules/workflow/services/workflow-settings.service.spec.ts
import { BadRequestException } from '@nestjs/common';
import { WORKFLOW_SETTING_KEYS, WorkflowSettingsService } from './workflow-settings.service';

function dbWith(rows: { key: string; value: string }[]) {
  return { icdSetting: { findMany: jest.fn().mockResolvedValue(rows) } };
}

describe('WorkflowSettingsService', () => {
  const service = new WorkflowSettingsService();

  it('returns the defaults when nothing is stored', async () => {
    const db = dbWith([]);
    await expect(service.get(db as never, 'icd-1')).resolves.toEqual({
      requireAppointmentIn: true,
      requireAppointmentOut: true,
      requireRepair: true,
      requireReleaseOrder: true,
      autoWorkInstructions: true,
      appointmentGraceMinutes: 60,
      enforcedSince: null,
    });
    expect(db.icdSetting.findMany).toHaveBeenCalledWith({
      where: { icdId: 'icd-1', key: { in: [...WORKFLOW_SETTING_KEYS] } },
      select: { key: true, value: true },
    });
  });

  it('parses stored values by type', async () => {
    const db = dbWith([
      { key: 'WORKFLOW_REQUIRE_APPOINTMENT_IN', value: 'false' },
      { key: 'WORKFLOW_REQUIRE_REPAIR', value: 'false' },
      { key: 'APPOINTMENT_GRACE_MINUTES', value: '15' },
      { key: 'WORKFLOW_ENFORCED_SINCE', value: '2026-12-09T00:00:00.000Z' },
    ]);
    const settings = await service.get(db as never, 'icd-1');
    expect(settings.requireAppointmentIn).toBe(false);
    expect(settings.requireAppointmentOut).toBe(true);
    expect(settings.requireRepair).toBe(false);
    expect(settings.appointmentGraceMinutes).toBe(15);
    expect(settings.enforcedSince?.toISOString()).toBe('2026-12-09T00:00:00.000Z');
  });

  it('treats an empty enforced-since value as unset', async () => {
    const settings = await service.get(dbWith([{ key: 'WORKFLOW_ENFORCED_SINCE', value: '' }]) as never, 'icd-1');
    expect(settings.enforcedSince).toBeNull();
  });

  it('fails loudly on a corrupt stored value', async () => {
    await expect(
      service.get(dbWith([{ key: 'WORKFLOW_REQUIRE_REPAIR', value: 'maybe' }]) as never, 'icd-1'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
