import { BadRequestException } from '@nestjs/common';
import { ContainerCategory, ContainerType, Prisma } from '../../../generated/prisma/client';
import { BILLING_ERROR_CODES } from '../constants/billing-error-codes.constants';

export const STORAGE_SETTING_KEYS = [
  'BILLING_FREE_STORAGE_DAYS',
  'BILLING_FREE_STORAGE_DAYS_BY_CATEGORY',
  'BILLING_FREE_STORAGE_DAYS_BY_CONTAINER_TYPE',
  'BILLING_STORAGE_DAY_BASIS',
];

export function resolveStoragePolicy(
  settings: { key: string; value: string }[],
  category: ContainerCategory,
  containerType: ContainerType,
) {
  const values = new Map(settings.map((setting) => [setting.key, setting.value]));
  const invalid = () =>
    new BadRequestException({
      code: BILLING_ERROR_CODES.BILLING_CONFIGURATION_MISSING,
      message: 'Cấu hình số ngày miễn lưu bãi hoặc cách tính ngày không hợp lệ.',
    });
  const parseDays = (value: unknown): number => {
    if ((typeof value !== 'number' && typeof value !== 'string') || String(value).trim() === '')
      throw invalid();
    const days = Number(value);
    if (!Number.isSafeInteger(days) || days < 0) throw invalid();
    return days;
  };
  const override = (key: string, allowed: string[], selected: string) => {
    const raw = values.get(key);
    if (raw === undefined) return undefined;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw invalid();
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw invalid();
    const entries = Object.entries(parsed);
    for (const [name, value] of entries) {
      if (!allowed.includes(name)) throw invalid();
      parseDays(value);
    }
    const selectedValue = (parsed as Record<string, unknown>)[selected];
    return selectedValue === undefined ? undefined : parseDays(selectedValue);
  };
  const defaultDays = parseDays(values.get('BILLING_FREE_STORAGE_DAYS') ?? 0);
  const categoryDays = override(
    'BILLING_FREE_STORAGE_DAYS_BY_CATEGORY',
    Object.values(ContainerCategory),
    category,
  );
  const typeDays = override(
    'BILLING_FREE_STORAGE_DAYS_BY_CONTAINER_TYPE',
    Object.values(ContainerType),
    containerType,
  );
  const basis = values.get('BILLING_STORAGE_DAY_BASIS') ?? 'WORKING';
  if (basis !== 'WORKING' && basis !== 'CALENDAR') throw invalid();
  return {
    freeStorageDays: categoryDays ?? typeDays ?? defaultDays,
    storageDayBasis: basis,
  } as const;
}

/** A started Vietnam civil day counts once; working-day tariffs exclude Saturday and Sunday. */
export function countStorageDays(start: Date, end: Date, basis: 'WORKING' | 'CALENDAR') {
  if (end < start) return 0;
  const dayMs = 86_400_000;
  const offset = 7 * 60 * 60 * 1000;
  const first = Math.floor((start.getTime() + offset) / dayMs);
  const last = Math.floor((end.getTime() + offset) / dayMs);
  const total = last - first + 1;
  if (basis === 'CALENDAR') return total;
  const weeks = Math.floor(total / 7);
  let count = weeks * 5;
  for (let day = first + weeks * 7; day <= last; day++) {
    const weekday = new Date(day * dayMs).getUTCDay();
    if (weekday !== 0 && weekday !== 6) count++;
  }
  return count;
}

interface SettlementInvoice {
  issuedAt: Date;
  status: string;
  totalAmount: Prisma.Decimal;
  paidAmount: Prisma.Decimal;
  allocations: { amount: Prisma.Decimal; createdAt: Date; payment: { paidAt: Date } }[];
}

// Reconstruct the first time every invoice already issued for this visit was settled.
// Later supplemental invoices cannot restart storage, but still block readiness.
export function findStorageSettlementAt(
  invoices: SettlementInvoice[],
  gateInAt: Date | null,
): Date | null {
  const active = invoices.filter((invoice) => invoice.status !== 'VOID');
  const points = [
    ...new Set(active.flatMap((invoice) => invoice.allocations.map((a) => a.createdAt.getTime()))),
  ].sort((a, b) => a - b);
  for (const point of points) {
    const issued = active.filter((invoice) => invoice.issuedAt.getTime() <= point);
    if (issued.length === 0) continue;
    const allocations = issued.map((invoice) =>
      invoice.allocations.filter((a) => a.createdAt.getTime() <= point),
    );
    const settled = issued.every(
      (invoice, index) =>
        invoice.status === 'PAID' &&
        new Prisma.Decimal(invoice.paidAmount).gte(invoice.totalAmount) &&
        (allocations[index] ?? [])
          .reduce((sum, a) => sum.plus(a.amount), new Prisma.Decimal(0))
          .gte(invoice.totalAmount),
    );
    if (!settled) continue;
    const dates = allocations.flat().map((a) => a.payment.paidAt.getTime());
    if (dates.length === 0) continue;
    return new Date(Math.max(gateInAt?.getTime() ?? -Infinity, ...dates));
  }
  return null;
}
