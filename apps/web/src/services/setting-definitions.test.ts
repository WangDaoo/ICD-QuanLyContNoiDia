import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  SETTING_DEFINITIONS,
  SETTING_GROUPS,
  defaultSettingValue,
  formatSettingValue,
  fromDraftValue,
  isSettingOn,
  parseSettingRows,
  settingDefinition,
  toDraftValue,
  validateSettingValue,
  type SettingDefinition,
} from './setting-definitions';

function definition(key: string): SettingDefinition {
  const found = settingDefinition(key);
  if (!found) throw new Error(`missing setting definition ${key}`);
  return found;
}

test('definitions cover operational and workflow keys exactly once', () => {
  const keys = SETTING_DEFINITIONS.map((item) => item.key);
  assert.equal(new Set(keys).size, keys.length);
  assert.deepEqual(
    SETTING_DEFINITIONS.filter((item) => item.group === 'OPERATIONS').map((item) => item.key),
    [
      'BILLING_FREE_STORAGE_DAYS',
      'GATE_PASS_TTL_HOURS',
      'GATE_IN_SLA_MINUTES',
      'YARD_ASSIGN_SLA_MINUTES',
      'OVERDUE_DEBT_DAYS',
    ],
  );
  assert.deepEqual(
    SETTING_DEFINITIONS.filter((item) => item.group === 'WORKFLOW').map((item) => item.key),
    [
      'WORKFLOW_REQUIRE_APPOINTMENT_IN',
      'WORKFLOW_REQUIRE_APPOINTMENT_OUT',
      'WORKFLOW_REQUIRE_REPAIR',
      'WORKFLOW_REQUIRE_RELEASE_ORDER',
      'WORKFLOW_AUTO_WORK_INSTRUCTIONS',
      'APPOINTMENT_GRACE_MINUTES',
      'WORKFLOW_ENFORCED_SINCE',
    ],
  );
  assert.deepEqual(
    SETTING_GROUPS.map((group) => group.label),
    ['Vận hành', 'Luồng ContPark'],
  );
});

test('integer validation keeps the existing range message', () => {
  const ttl = definition('GATE_PASS_TTL_HOURS');
  assert.equal(validateSettingValue(ttl, '24'), null);
  assert.equal(validateSettingValue(ttl, ' 48 '), null);
  assert.equal(validateSettingValue(ttl, '0'), 'Nhập số nguyên từ 1 đến 168.');
  assert.equal(validateSettingValue(ttl, '2.5'), 'Nhập số nguyên từ 1 đến 168.');
  assert.equal(validateSettingValue(ttl, ''), 'Nhập số nguyên từ 1 đến 168.');
  const grace = definition('APPOINTMENT_GRACE_MINUTES');
  assert.equal(validateSettingValue(grace, '0'), null);
  assert.equal(validateSettingValue(grace, '1440'), null);
  assert.equal(validateSettingValue(grace, '1441'), 'Nhập số nguyên từ 0 đến 1440.');
});

test('boolean and datetime validation', () => {
  const repair = definition('WORKFLOW_REQUIRE_REPAIR');
  assert.equal(validateSettingValue(repair, 'true'), null);
  assert.equal(validateSettingValue(repair, 'false'), null);
  assert.equal(validateSettingValue(repair, 'yes'), 'Giá trị bật/tắt không hợp lệ.');
  const since = definition('WORKFLOW_ENFORCED_SINCE');
  assert.equal(validateSettingValue(since, '2026-12-09T08:30'), null);
  assert.equal(validateSettingValue(since, ''), 'Nhập ngày giờ hợp lệ.');
  assert.equal(validateSettingValue(since, 'abc'), 'Nhập ngày giờ hợp lệ.');
  assert.equal(validateSettingValue(since, '2026-13-40T99:99'), 'Nhập ngày giờ hợp lệ.');
});

test('draft values fall back to defaults and trim on save', () => {
  assert.equal(toDraftValue(definition('GATE_PASS_TTL_HOURS'), undefined), '24');
  assert.equal(toDraftValue(definition('GATE_PASS_TTL_HOURS'), '72'), '72');
  assert.equal(toDraftValue(definition('WORKFLOW_REQUIRE_REPAIR'), undefined), 'true');
  assert.equal(toDraftValue(definition('WORKFLOW_REQUIRE_REPAIR'), 'false'), 'false');
  assert.equal(fromDraftValue(definition('GATE_PASS_TTL_HOURS'), ' 48 '), '48');
});

test('datetime drafts round-trip through local time', () => {
  const since = definition('WORKFLOW_ENFORCED_SINCE');
  const iso = '2026-12-09T01:30:00.000Z';
  const draft = toDraftValue(since, iso);
  assert.match(draft, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  assert.equal(fromDraftValue(since, draft), iso);
  assert.equal(toDraftValue(since, undefined), '');
  assert.equal(toDraftValue(since, 'not-a-date'), '');
});

test('parseSettingRows tolerates typed values and skips broken rows', () => {
  assert.deepEqual(
    parseSettingRows([
      { key: 'GATE_PASS_TTL_HOURS', value: '48', type: 'integer' },
      { key: 'WORKFLOW_REQUIRE_REPAIR', value: false },
      { key: 'APPOINTMENT_GRACE_MINUTES', value: 30 },
      { key: 'BROKEN', value: { nested: true } },
      { value: '1' },
      null,
      'GATE_IN_SLA_MINUTES',
    ]),
    {
      GATE_PASS_TTL_HOURS: '48',
      WORKFLOW_REQUIRE_REPAIR: 'false',
      APPOINTMENT_GRACE_MINUTES: '30',
    },
  );
});

test('defaults, switch state and readable values', () => {
  const repair = definition('WORKFLOW_REQUIRE_REPAIR');
  assert.equal(defaultSettingValue(repair), 'true');
  assert.equal(defaultSettingValue(definition('APPOINTMENT_GRACE_MINUTES')), '60');
  assert.equal(defaultSettingValue(definition('WORKFLOW_ENFORCED_SINCE')), null);
  assert.equal(formatSettingValue(repair, 'true'), 'Bật');
  assert.equal(formatSettingValue(repair, 'false'), 'Tắt');
  assert.equal(formatSettingValue(definition('GATE_PASS_TTL_HOURS'), '24'), '24');
  assert.equal(formatSettingValue(definition('WORKFLOW_ENFORCED_SINCE'), undefined), 'Chưa đặt');
  if (repair.type !== 'boolean') throw new Error('WORKFLOW_REQUIRE_REPAIR must be boolean');
  assert.equal(isSettingOn(repair, undefined), true);
  assert.equal(isSettingOn(repair, 'false'), false);
  assert.equal(isSettingOn(repair, 'true'), true);
});
