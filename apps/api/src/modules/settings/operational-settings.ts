// src/modules/settings/operational-settings.ts
import { BadRequestException } from '@nestjs/common';

export type OperationalSettingType = 'integer' | 'boolean' | 'datetime';

type IntegerDefinition = { type: 'integer'; defaultValue: number; minimum: number; maximum: number };
type BooleanDefinition = { type: 'boolean'; defaultValue: boolean };
type DatetimeDefinition = { type: 'datetime'; defaultValue: null };
type SettingDefinition = IntegerDefinition | BooleanDefinition | DatetimeDefinition;

export const operationalSettings = {
  BILLING_FREE_STORAGE_DAYS: { type: 'integer', defaultValue: 5, minimum: 0, maximum: 36500 },
  GATE_PASS_TTL_HOURS: { type: 'integer', defaultValue: 24, minimum: 1, maximum: 168 },
  GATE_IN_SLA_MINUTES: { type: 'integer', defaultValue: 120, minimum: 1, maximum: 525600 },
  YARD_ASSIGN_SLA_MINUTES: { type: 'integer', defaultValue: 60, minimum: 1, maximum: 525600 },
  OVERDUE_DEBT_DAYS: { type: 'integer', defaultValue: 30, minimum: 1, maximum: 36500 },
  APPOINTMENT_GRACE_MINUTES: { type: 'integer', defaultValue: 60, minimum: 0, maximum: 1440 },
  WORKFLOW_REQUIRE_APPOINTMENT_IN: { type: 'boolean', defaultValue: true },
  WORKFLOW_REQUIRE_APPOINTMENT_OUT: { type: 'boolean', defaultValue: true },
  WORKFLOW_REQUIRE_REPAIR: { type: 'boolean', defaultValue: true },
  WORKFLOW_REQUIRE_RELEASE_ORDER: { type: 'boolean', defaultValue: true },
  WORKFLOW_AUTO_WORK_INSTRUCTIONS: { type: 'boolean', defaultValue: true },
  WORKFLOW_ENFORCED_SINCE: { type: 'datetime', defaultValue: null },
} as const satisfies Record<string, SettingDefinition>;

export type OperationalSetting = keyof typeof operationalSettings;

type KeysOfType<T extends OperationalSettingType> = {
  [K in OperationalSetting]: (typeof operationalSettings)[K]['type'] extends T ? K : never;
}[OperationalSetting];

export type IntegerSetting = KeysOfType<'integer'>;
export type BooleanSetting = KeysOfType<'boolean'>;
export type DatetimeSetting = KeysOfType<'datetime'>;

const ISO_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?(Z|[+-]\d{2}:\d{2})$/;

function invalid(message: string): BadRequestException {
  return new BadRequestException({ code: 'SETTING_VALUE_INVALID', message });
}

export function isOperationalSetting(key: string): key is OperationalSetting {
  return Object.prototype.hasOwnProperty.call(operationalSettings, key);
}

export function settingNumber(key: IntegerSetting, stored?: string | null): number {
  const { defaultValue, minimum, maximum } = operationalSettings[key];
  if (stored === undefined || stored === null) return defaultValue;
  const value = Number(stored);
  if (!/^\d+$/.test(stored) || !Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw invalid(key + ': nhập số nguyên từ ' + minimum + ' đến ' + maximum + '.');
  }
  return value;
}

export function settingBoolean(key: BooleanSetting, stored?: string | null): boolean {
  if (stored === undefined || stored === null) return operationalSettings[key].defaultValue;
  if (stored === 'true') return true;
  if (stored === 'false') return false;
  throw invalid(key + ": chỉ nhận 'true' hoặc 'false'.");
}

export function settingDate(key: DatetimeSetting, stored?: string | null): Date | null {
  if (stored === undefined || stored === null || stored === '') return operationalSettings[key].defaultValue;
  const value = new Date(stored);
  if (!ISO_DATETIME.test(stored) || Number.isNaN(value.getTime())) {
    throw invalid(key + ': nhập thời điểm ISO-8601, ví dụ 2026-12-09T00:00:00.000Z.');
  }
  return value;
}

export function validateSettingValue(key: OperationalSetting, value: string): void {
  const definition: SettingDefinition = operationalSettings[key];
  if (definition.type === 'integer') settingNumber(key as IntegerSetting, value);
  else if (definition.type === 'boolean') settingBoolean(key as BooleanSetting, value);
  else settingDate(key as DatetimeSetting, value);
}

export function settingDefault(key: OperationalSetting): string {
  const definition: SettingDefinition = operationalSettings[key];
  return definition.defaultValue === null ? '' : String(definition.defaultValue);
}
