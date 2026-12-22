export type SettingType = 'integer' | 'boolean' | 'datetime';
export type SettingGroupId = 'OPERATIONS' | 'WORKFLOW';

interface SettingDefinitionBase {
  key: string;
  label: string;
  description?: string;
  group: SettingGroupId;
}

export interface IntegerSettingDefinition extends SettingDefinitionBase {
  type: 'integer';
  defaultValue: number;
  min: number;
  max: number;
}

export interface BooleanSettingDefinition extends SettingDefinitionBase {
  type: 'boolean';
  defaultValue: boolean;
  disableWarning?: string;
}

export interface DatetimeSettingDefinition extends SettingDefinitionBase {
  type: 'datetime';
  defaultValue: null;
  changeWarning?: string;
}

export type SettingDefinition =
  | IntegerSettingDefinition
  | BooleanSettingDefinition
  | DatetimeSettingDefinition;

export interface SettingGroup {
  id: SettingGroupId;
  label: string;
  description: string;
}

export const SETTING_GROUPS: readonly SettingGroup[] = [
  { id: 'OPERATIONS', label: 'Vận hành', description: 'Thời hạn lưu bãi, hiệu lực phiếu, SLA và cảnh báo công nợ.' },
  {
    id: 'WORKFLOW',
    label: 'Luồng ContPark',
    description: 'Bật hoặc tắt các chốt chặn tại cổng và việc tự sinh Work Instruction.',
  },
];

export const SETTING_DEFINITIONS: readonly SettingDefinition[] = [
  {
    key: 'BILLING_FREE_STORAGE_DAYS',
    label: 'Lưu bãi miễn phí (ngày)',
    group: 'OPERATIONS',
    type: 'integer',
    defaultValue: 5,
    min: 0,
    max: 36500,
  },
  {
    key: 'GATE_PASS_TTL_HOURS',
    label: 'Hiệu lực phiếu ra cổng (giờ)',
    group: 'OPERATIONS',
    type: 'integer',
    defaultValue: 24,
    min: 1,
    max: 168,
  },
  {
    key: 'GATE_IN_SLA_MINUTES',
    label: 'SLA tiếp nhận cổng (phút)',
    group: 'OPERATIONS',
    type: 'integer',
    defaultValue: 120,
    min: 1,
    max: 525600,
  },
  {
    key: 'YARD_ASSIGN_SLA_MINUTES',
    label: 'SLA xếp vị trí (phút)',
    group: 'OPERATIONS',
    type: 'integer',
    defaultValue: 60,
    min: 1,
    max: 525600,
  },
  {
    key: 'OVERDUE_DEBT_DAYS',
    label: 'Cảnh báo sau số ngày quá hạn nợ',
    group: 'OPERATIONS',
    type: 'integer',
    defaultValue: 30,
    min: 1,
    max: 36500,
  },
  {
    key: 'WORKFLOW_REQUIRE_APPOINTMENT_IN',
    label: 'Bắt buộc lịch hẹn khi xe vào',
    description:
      'Gate-in bị chặn nếu xe không có lịch hẹn chiều vào khớp biển số hoặc số container trong khung giờ.',
    group: 'WORKFLOW',
    type: 'boolean',
    defaultValue: true,
    disableWarning: 'Tắt chốt lịch hẹn xe vào? Xe không có lịch hẹn sẽ được gate-in bình thường.',
  },
  {
    key: 'WORKFLOW_REQUIRE_APPOINTMENT_OUT',
    label: 'Bắt buộc lịch hẹn khi xe ra',
    description: 'Chặn cấp phiếu ra cổng và cho xe ra nếu không có lịch hẹn chiều ra còn hiệu lực.',
    group: 'WORKFLOW',
    type: 'boolean',
    defaultValue: true,
    disableWarning: 'Tắt chốt lịch hẹn xe ra? Cấp phiếu ra cổng và cho xe ra sẽ không còn kiểm tra lịch hẹn.',
  },
  {
    key: 'WORKFLOW_REQUIRE_REPAIR',
    label: 'Container hỏng phải sửa xong mới xuất',
    description: 'Chặn cấp phiếu ra cổng khi container còn hư hỏng hoặc lệnh sửa chưa hoàn tất.',
    group: 'WORKFLOW',
    type: 'boolean',
    defaultValue: true,
    disableWarning: 'Tắt chốt sửa chữa? Container hỏng sẽ được cấp phiếu ra cổng mà không cần sửa xong.',
  },
  {
    key: 'WORKFLOW_REQUIRE_RELEASE_ORDER',
    label: 'Bắt buộc lệnh xuất hàng trước khi cấp phiếu ra cổng',
    description: 'Chỉ cấp phiếu ra cổng khi container có lệnh xuất hàng đã duyệt.',
    group: 'WORKFLOW',
    type: 'boolean',
    defaultValue: true,
    disableWarning: 'Tắt chốt lệnh xuất hàng? Phiếu ra cổng sẽ được cấp mà không cần lệnh xuất hàng.',
  },
  {
    key: 'WORKFLOW_AUTO_WORK_INSTRUCTIONS',
    label: 'Tự sinh Work Instruction',
    description: 'Tự tạo và tự đóng lệnh tác nghiệp theo sự kiện cổng, bãi và sửa chữa.',
    group: 'WORKFLOW',
    type: 'boolean',
    defaultValue: true,
    disableWarning: 'Tắt tự sinh Work Instruction? Điều độ sẽ phải tạo lệnh tác nghiệp thủ công.',
  },
  {
    key: 'APPOINTMENT_GRACE_MINUTES',
    label: 'Biên dung sai lịch hẹn (phút)',
    description:
      'Xe đến sớm hơn giờ bắt đầu hoặc trễ hơn giờ kết thúc trong khoảng này vẫn được tính là đúng hẹn.',
    group: 'WORKFLOW',
    type: 'integer',
    defaultValue: 60,
    min: 0,
    max: 1440,
  },
  {
    key: 'WORKFLOW_ENFORCED_SINCE',
    label: 'Áp dụng chốt chặn từ thời điểm',
    description: 'Visit tạo trước mốc này được miễn mọi chốt.',
    group: 'WORKFLOW',
    type: 'datetime',
    defaultValue: null,
    changeWarning: 'Đổi mốc áp dụng chốt chặn? Visit tạo trước mốc mới sẽ được miễn mọi chốt.',
  },
];

export function settingDefinition(key: string): SettingDefinition | undefined {
  return SETTING_DEFINITIONS.find((item) => item.key === key);
}

export function defaultSettingValue(definition: SettingDefinition): string | null {
  if (definition.type === 'datetime') return null;
  return String(definition.defaultValue);
}

export function normalizeSettingValue(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

export function parseSettingRows(rows: readonly unknown[]): Record<string, string> {
  const values: Record<string, string> = {};
  for (const row of rows) {
    if (typeof row !== 'object' || row === null || Array.isArray(row)) continue;
    const { key, value } = row as { key?: unknown; value?: unknown };
    if (typeof key !== 'string' || !key) continue;
    const normalized = normalizeSettingValue(value);
    if (normalized !== null) values[key] = normalized;
  }
  return values;
}

export function isSettingOn(definition: BooleanSettingDefinition, stored: string | undefined): boolean {
  if (stored === undefined) return definition.defaultValue;
  return stored === 'true';
}

const pad = (value: number) => String(value).padStart(2, '0');
const LOCAL_DATETIME_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2})?$/;

function isValidLocalDatetime(value: string): boolean {
  const match = LOCAL_DATETIME_PATTERN.exec(value);
  if (!match) return false;
  const [, year, month, day, hour, minute] = match.map(Number);
  const date = new Date(year, month - 1, day, hour, minute);
  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day &&
    date.getHours() === hour &&
    date.getMinutes() === minute
  );
}

export function toDraftValue(definition: SettingDefinition, stored: string | undefined): string {
  if (definition.type !== 'datetime') return stored ?? String(definition.defaultValue);
  if (!stored) return '';
  const date = new Date(stored);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function fromDraftValue(definition: SettingDefinition, draft: string): string {
  const trimmed = draft.trim();
  if (definition.type !== 'datetime') return trimmed;
  return new Date(trimmed).toISOString();
}

export function validateSettingValue(definition: SettingDefinition, draft: string): string | null {
  const value = draft.trim();
  switch (definition.type) {
    case 'integer': {
      const parsed = Number(value);
      const valid =
        /^\d+$/.test(value) &&
        Number.isSafeInteger(parsed) &&
        parsed >= definition.min &&
        parsed <= definition.max;
      return valid ? null : `Nhập số nguyên từ ${definition.min} đến ${definition.max}.`;
    }
    case 'boolean':
      return value === 'true' || value === 'false' ? null : 'Giá trị bật/tắt không hợp lệ.';
    case 'datetime':
      return isValidLocalDatetime(value) ? null : 'Nhập ngày giờ hợp lệ.';
  }
}

export function formatSettingValue(definition: SettingDefinition, value: string | null | undefined): string {
  if (definition.type === 'boolean') return value === 'true' ? 'Bật' : 'Tắt';
  if (definition.type === 'datetime') {
    if (!value) return 'Chưa đặt';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? 'Chưa đặt' : date.toLocaleString('vi-VN');
  }
  return value ?? '';
}
