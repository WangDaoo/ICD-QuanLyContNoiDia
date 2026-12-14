import { isRecord } from './mappers/api-response.mapper';

export const reports = {
  gate: ['Hoạt động cổng', 'gate-activity'],
  turnover: ['Vòng quay container', 'container-turnover'],
  yard: ['Tồn bãi hiện tại', 'yard-inventory/current'],
  eod: ['Tồn bãi cuối ngày', 'yard-inventory/eod'],
  revenue: ['Doanh thu theo phân bổ thanh toán', 'revenue'],
  debt: ['Công nợ hiện tại', 'outstanding-debt'],
  handover: ['Bàn giao theo ngày tạo', 'handovers'],
} as const;

export type ReportKind = keyof typeof reports;
export type DateRange = { fromDate: string; toDate: string };
export function reportRequest(kind: ReportKind, range: DateRange) {
  const params =
    kind === 'eod' ? { date: range.toDate } : kind === 'yard' || kind === 'debt' ? {} : range;
  return { path: '/reports/' + reports[kind][1], params };
}
const labels = {
  date: 'Ngày',
  hour: 'Giờ',
  gateIn: 'Lượt vào',
  gateOut: 'Lượt ra',
  containerNumber: 'Container',
  containerType: 'Loại',
  gateInAt: 'Vào cổng',
  gateOutAt: 'Ra cổng',
  dwellHours: 'Giờ lưu bãi',
  state: 'Trạng thái',
  blockCode: 'Block',
  slotCode: 'Vị trí',
  bucket: 'Kỳ',
  amount: 'Số tiền (VND)',
  paymentRef: 'Mã thanh toán',
  method: 'Hình thức',
  paidAt: 'Thanh toán lúc',
  allocatedAt: 'Phân bổ lúc',
  invoiceNo: 'Hóa đơn',
  dueAt: 'Hạn thanh toán',
  outstandingAmount: 'Còn nợ (VND)',
  daysOverdue: 'Số ngày quá hạn',
  debtAlert: 'Cảnh báo nợ',
  transportCode: 'Mã bàn giao',
  status: 'Trạng thái',
  createdAt: 'Ngày tạo',
  count: 'Số container',
  consigneeName: 'Chủ hàng',
  totalOutstanding: 'Còn nợ (VND)',
  overdueAmount: 'Quá hạn (VND)',
  invoiceCount: 'Số hóa đơn',
  consignee: 'Chủ hàng',
} as const;
type Field = keyof typeof labels;
export type ReportRow = Record<string, unknown>;
export type ReportTable = { name: string; columns: Field[]; rows: ReportRow[] };
export const fieldLabel = (field: Field) => labels[field];

export function reportTables(kind: ReportKind, body: unknown): ReportTable[] {
  if (!isRecord(body)) throw new Error('Phản hồi báo cáo không hợp lệ.');
  function table(name: string, key: string, ...columns: Field[]): ReportTable {
    const rows = (body as ReportRow)[key];
    if (!Array.isArray(rows) || !rows.every(isRecord))
      throw new Error('Thiếu dữ liệu báo cáo ' + name + '.');
    return { name, columns, rows };
  }
  switch (kind) {
    case 'gate':
      return [
        table('Theo ngày', 'daily', 'date', 'gateIn', 'gateOut'),
        table('Theo giờ trong kỳ', 'hourly', 'hour', 'gateIn', 'gateOut'),
      ];
    case 'turnover':
      return [
        table(
          'Container đã ra cổng',
          'data',
          'containerNumber',
          'containerType',
          'gateInAt',
          'gateOutAt',
          'dwellHours',
        ),
      ];
    case 'yard':
    case 'eod':
      return [
        table(
          'Container theo vị trí',
          'data',
          'containerNumber',
          'containerType',
          'blockCode',
          'slotCode',
        ),
        table('Tổng hợp theo Block', 'byBlock', 'blockCode', 'count'),
      ];
    case 'revenue':
      return [
        table('Doanh thu theo kỳ', 'series', 'bucket', 'amount'),
        table(
          'Chi tiết phân bổ',
          'data',
          'paymentRef',
          'invoiceNo',
          'allocatedAt',
          'paidAt',
          'method',
          'amount',
        ),
      ];
    case 'debt':
      return [
        table(
          'Hóa đơn còn nợ',
          'data',
          'invoiceNo',
          'consignee',
          'dueAt',
          'outstandingAmount',
          'daysOverdue',
          'debtAlert',
        ),
        table(
          'Theo chủ hàng',
          'byConsignee',
          'consigneeName',
          'invoiceCount',
          'totalOutstanding',
          'overdueAmount',
        ),
      ];
    case 'handover': {
      const detail = table(
        'Chi tiết bàn giao',
        'data',
        'transportCode',
        'containerNumber',
        'status',
        'createdAt',
      );
      const counts = new Map<string, number>();
      for (const row of detail.rows) {
        const status = cellText(row.status);
        counts.set(status, (counts.get(status) ?? 0) + 1);
      }
      return [
        detail,
        {
          name: 'Theo trạng thái',
          columns: ['status', 'count'],
          rows: Array.from(counts, ([status, count]) => ({ status, count })),
        },
      ];
    }
  }
}

export function cellText(value: unknown) {
  if (isRecord(value)) return String(value.name ?? '');
  if (typeof value === 'boolean') return value ? 'Có' : 'Không';
  return value == null ? '' : String(value);
}
export function toCsv(table: ReportTable) {
  const escape = (value: unknown) => {
    const text = cellText(value);
    const safe = typeof value !== 'number' && /^\s*[=+@-]|^[\t\r\n]/.test(text) ? "'" + text : text;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  return [
    table.columns.map(fieldLabel),
    ...table.rows.map((row) => table.columns.map((key) => row[key])),
  ]
    .map((row) => row.map(escape).join(','))
    .join('\r\n');
}
