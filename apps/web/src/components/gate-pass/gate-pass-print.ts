// apps/web/src/components/gate-pass/gate-pass-print.ts
import { formatVietnamDateTime } from '../../lib/time';
import { containerSpecLabel, type GatePassRow } from '../../services/mappers/gate-pass-row.mapper';

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}

function containerCell(row: GatePassRow): string {
  const spec = containerSpecLabel(row.containerSize, row.containerType);
  if (!row.containerNumber) return spec ? escapeHtml(spec) : '—';
  return spec
    ? `${escapeHtml(row.containerNumber)} (${escapeHtml(spec)})`
    : escapeHtml(row.containerNumber);
}

/**
 * A standalone page for the driver's copy. Every API value is escaped; only `qrSvg`, which
 * `react-qr-code` generated in our own DOM, is embedded as is.
 */
export function gatePassPrintHtml(row: GatePassRow, qrSvg: string): string {
  const lines: Array<[string, string]> = [
    ['Mã phiếu', escapeHtml(row.code || '—')],
    ['Container', containerCell(row)],
    ['Biển số xe', escapeHtml(row.vehiclePlate || '—')],
    ['Người nhận', escapeHtml(row.receiverName || '—')],
    ['CMND / CCCD', escapeHtml(row.receiverIdNumber || '—')],
    ['Cấp lúc', escapeHtml(formatVietnamDateTime(row.issuedAt) || '—')],
    ['Hết hạn', escapeHtml(formatVietnamDateTime(row.expiresAt) || '—')],
  ];
  const tableRows = lines
    .map(([label, value]) => `<tr><th>${escapeHtml(label)}</th><td>${value}</td></tr>`)
    .join('');
  return [
    '<!doctype html>',
    '<html lang="vi">',
    '<head>',
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'">',
    '<meta charset="utf-8">',
    `<title>Phiếu ra cổng ${escapeHtml(row.code)}</title>`,
    '<style>',
    'body{font-family:system-ui,sans-serif;margin:24px;color:#0f172a}',
    'h1{font-size:20px;margin:0 0 16px}',
    '.qr{width:200px;height:200px;margin:0 0 16px}',
    '.qr svg{width:100%;height:100%}',
    'table{border-collapse:collapse}',
    'th{text-align:left;padding:4px 16px 4px 0;color:#475569;font-weight:600}',
    'td{padding:4px 0}',
    '</style>',
    '</head>',
    '<body>',
    '<h1>Phiếu ra cổng</h1>',
    `<div class="qr">${qrSvg}</div>`,
    `<table>${tableRows}</table>`,
    '</body>',
    '</html>',
  ].join('\n');
}

/** Opens the browser print dialog for one pass. Returns false when the popup was blocked. */
export function printGatePass(row: GatePassRow, qrSvg: string): boolean {
  const popup = window.open('', '_blank');
  if (!popup || popup.closed) return false;
  // The popup only shows our own page; cut the link back to the app.
  popup.opener = null;
  popup.addEventListener?.('afterprint', () => popup.close());
  popup.document.open();
  popup.document.write(gatePassPrintHtml(row, qrSvg));
  popup.document.close();
  popup.focus();
  popup.print();
  return true;
}
