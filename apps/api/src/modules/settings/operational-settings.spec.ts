import { BadRequestException } from '@nestjs/common';
import {
  isOperationalSetting,
  operationalSettings,
  settingBoolean,
  settingDate,
  settingDefault,
  settingNumber,
  validateSettingValue,
} from './operational-settings';

describe('operational settings', () => {
  it('declares a type for every setting, including the workflow keys', () => {
    expect(operationalSettings.GATE_PASS_TTL_HOURS.type).toBe('integer');
    expect(operationalSettings.APPOINTMENT_GRACE_MINUTES.type).toBe('integer');
    expect(operationalSettings.WORKFLOW_REQUIRE_APPOINTMENT_IN.type).toBe('boolean');
    expect(operationalSettings.WORKFLOW_REQUIRE_APPOINTMENT_OUT.type).toBe('boolean');
    expect(operationalSettings.WORKFLOW_REQUIRE_REPAIR.type).toBe('boolean');
    expect(operationalSettings.WORKFLOW_REQUIRE_RELEASE_ORDER.type).toBe('boolean');
    expect(operationalSettings.WORKFLOW_AUTO_WORK_INSTRUCTIONS.type).toBe('boolean');
    expect(operationalSettings.WORKFLOW_ENFORCED_SINCE.type).toBe('datetime');
    expect(isOperationalSetting('WORKFLOW_REQUIRE_REPAIR')).toBe(true);
    expect(isOperationalSetting('billing.currency')).toBe(false);
  });

  it('parses integers with defaults and range checks', () => {
    expect(settingNumber('APPOINTMENT_GRACE_MINUTES')).toBe(60);
    expect(settingNumber('APPOINTMENT_GRACE_MINUTES', '0')).toBe(0);
    expect(() => settingNumber('APPOINTMENT_GRACE_MINUTES', '1441')).toThrow(BadRequestException);
  });

  it('parses booleans strictly', () => {
    expect(settingBoolean('WORKFLOW_REQUIRE_REPAIR')).toBe(true);
    expect(settingBoolean('WORKFLOW_REQUIRE_REPAIR', 'false')).toBe(false);
    expect(settingBoolean('WORKFLOW_REQUIRE_REPAIR', 'true')).toBe(true);
    expect(() => settingBoolean('WORKFLOW_REQUIRE_REPAIR', 'TRUE')).toThrow(BadRequestException);
  });

  it('parses ISO-8601 datetimes and treats empty values as unset', () => {
    expect(settingDate('WORKFLOW_ENFORCED_SINCE')).toBeNull();
    expect(settingDate('WORKFLOW_ENFORCED_SINCE', null)).toBeNull();
    expect(settingDate('WORKFLOW_ENFORCED_SINCE', '')).toBeNull();
    expect(settingDate('WORKFLOW_ENFORCED_SINCE', '2026-12-09T01:02:03.456Z')?.toISOString()).toBe(
      '2026-12-09T01:02:03.456Z',
    );
    expect(() => settingDate('WORKFLOW_ENFORCED_SINCE', '2026-12-09')).toThrow(BadRequestException);
    expect(() => settingDate('WORKFLOW_ENFORCED_SINCE', '2026-13-45T00:00:00Z')).toThrow(BadRequestException);
  });

  it('validates by type and renders defaults as strings', () => {
    expect(() => validateSettingValue('WORKFLOW_REQUIRE_REPAIR', 'yes')).toThrow(BadRequestException);
    expect(() => validateSettingValue('WORKFLOW_ENFORCED_SINCE', 'abc')).toThrow(BadRequestException);
    expect(() => validateSettingValue('GATE_PASS_TTL_HOURS', '24')).not.toThrow();
    expect(settingDefault('GATE_PASS_TTL_HOURS')).toBe('24');
    expect(settingDefault('WORKFLOW_REQUIRE_REPAIR')).toBe('true');
    expect(settingDefault('WORKFLOW_ENFORCED_SINCE')).toBe('');
  });
});
