import type { TableApiParams } from '../../components/data-table/table-query';
import { vietnamBusinessDateToIso } from '../../lib/time';
import type { ContainerConditionCode, EirListItem, EirType, SealStatus } from '../api/eir.service';
import { asEnum, asNumber, asOptionalString, asString } from './api-response.mapper';

export const EIR_TYPES = ['GATE_IN', 'GATE_OUT', 'SURVEY'] as const satisfies readonly EirType[];
export const EIR_CONDITION_CODES = [
  'SOUND',
  'MINOR_DAMAGE',
  'MAJOR_DAMAGE',
  'NOT_SUITABLE_FOR_USE',
] as const satisfies readonly ContainerConditionCode[];
export const EIR_SEAL_STATUSES = ['INTACT', 'BROKEN', 'MISSING', 'NOT_APPLICABLE'] as const satisfies readonly SealStatus[];

/** The API list item already has the shape the table needs. */
export type EirRow = EirListItem;

export function mapEirRow(record: Record<string, unknown>): EirRow {
  return {
    id: asString(record.id),
    eirType: asEnum(record.eirType, EIR_TYPES, 'GATE_IN'),
    conditionCode: asEnum(record.conditionCode, EIR_CONDITION_CODES, 'SOUND'),
    sealStatus: asEnum(record.sealStatus, EIR_SEAL_STATUSES, 'NOT_APPLICABLE'),
    sealNumber: asOptionalString(record.sealNumber) ?? null,
    overallNotes: asOptionalString(record.overallNotes) ?? null,
    pdfUrl: asOptionalString(record.pdfUrl) ?? null,
    createdAt: asString(record.createdAt),
    createdByName: asOptionalString(record.createdByName) ?? null,
    damageCount: asNumber(record.damageCount),
    containerVisitId: asString(record.containerVisitId),
    containerNumber: asOptionalString(record.containerNumber) ?? null,
  };
}

/** ISO 6346 numbers are 4 letters + 7 digits; keep only what can be part of one (API: ≤ 11, `[A-Z0-9]`). */
export function normalizeContainerNumber(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11);
}

const DAY_MS = 24 * 60 * 60 * 1000;
const BUSINESS_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Start of a Vietnam business day in epoch ms; null for anything that is not a real `YYYY-MM-DD`. */
function dayStart(value: string | number | undefined): number | null {
  if (typeof value !== 'string' || !BUSINESS_DATE.test(value)) return null;
  const iso = vietnamBusinessDateToIso(value);
  return iso ? Date.parse(iso) : null;
}

function isConditionCode(value: unknown): value is ContainerConditionCode {
  return typeof value === 'string' && (EIR_CONDITION_CODES as readonly string[]).includes(value);
}

/** Table params → `GET /eir` params: inclusive Vietnam-day range, only values the DTO accepts. */
export function eirApiParams(params: TableApiParams): TableApiParams {
  const { fromDate, toDate, containerNumber, conditionCode, ...rest } = params;
  const from = dayStart(fromDate);
  const to = dayStart(toDate);
  const container = typeof containerNumber === 'string' ? normalizeContainerNumber(containerNumber) : '';
  return {
    ...rest,
    ...(container ? { containerNumber: container } : {}),
    ...(isConditionCode(conditionCode) ? { conditionCode } : {}),
    ...(from !== null ? { fromDate: new Date(from).toISOString() } : {}),
    ...(to !== null ? { toDate: new Date(to + DAY_MS - 1).toISOString() } : {}),
  };
}
