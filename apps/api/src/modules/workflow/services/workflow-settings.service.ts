// src/modules/workflow/services/workflow-settings.service.ts
import { Injectable } from '@nestjs/common';
import { settingBoolean, settingDate, settingNumber } from '../../settings/operational-settings';
import type { WorkflowDb, WorkflowSettings } from '../types/checkpoint.types';

export const WORKFLOW_SETTING_KEYS = [
  'WORKFLOW_REQUIRE_APPOINTMENT_IN',
  'WORKFLOW_REQUIRE_APPOINTMENT_OUT',
  'WORKFLOW_REQUIRE_REPAIR',
  'WORKFLOW_REQUIRE_RELEASE_ORDER',
  'WORKFLOW_AUTO_WORK_INSTRUCTIONS',
  'APPOINTMENT_GRACE_MINUTES',
  'WORKFLOW_ENFORCED_SINCE',
] as const;

@Injectable()
export class WorkflowSettingsService {
  async get(db: WorkflowDb, icdId: string): Promise<WorkflowSettings> {
    const rows = await db.icdSetting.findMany({
      where: { icdId, key: { in: [...WORKFLOW_SETTING_KEYS] } },
      select: { key: true, value: true },
    });
    const stored = new Map(rows.map((row) => [row.key, row.value]));

    return {
      requireAppointmentIn: settingBoolean('WORKFLOW_REQUIRE_APPOINTMENT_IN', stored.get('WORKFLOW_REQUIRE_APPOINTMENT_IN')),
      requireAppointmentOut: settingBoolean(
        'WORKFLOW_REQUIRE_APPOINTMENT_OUT',
        stored.get('WORKFLOW_REQUIRE_APPOINTMENT_OUT'),
      ),
      requireRepair: settingBoolean('WORKFLOW_REQUIRE_REPAIR', stored.get('WORKFLOW_REQUIRE_REPAIR')),
      requireReleaseOrder: settingBoolean('WORKFLOW_REQUIRE_RELEASE_ORDER', stored.get('WORKFLOW_REQUIRE_RELEASE_ORDER')),
      autoWorkInstructions: settingBoolean(
        'WORKFLOW_AUTO_WORK_INSTRUCTIONS',
        stored.get('WORKFLOW_AUTO_WORK_INSTRUCTIONS'),
      ),
      appointmentGraceMinutes: settingNumber('APPOINTMENT_GRACE_MINUTES', stored.get('APPOINTMENT_GRACE_MINUTES')),
      enforcedSince: settingDate('WORKFLOW_ENFORCED_SINCE', stored.get('WORKFLOW_ENFORCED_SINCE')),
    };
  }
}
