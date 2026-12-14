import {
  BillableQuantityCalculator,
  ContainerVisitBillingContext,
} from './billable-quantity.calculator';

describe('storage quantity', () => {
  const calculator = new BillableQuantityCalculator();
  function storage(asOfDate: string, options: Record<string, unknown> = {}) {
    const context = {
      visit: { id: 'visit', gateInAt: new Date('2026-12-04T03:00:00Z'), gateOutAt: null },
      asOfDate: new Date(asOfDate),
      ...options,
    } as ContainerVisitBillingContext;
    return (
      calculator.calculateBillableItems(context).find((item) => item.serviceCode === 'STORAGE')
        ?.quantity ?? 0
    );
  }

  it('bills storage from the first working day when no free days are configured', () => {
    expect(storage('2026-12-04T04:00:00Z')).toBe(1); // 1 elapsed day, 0 free days → 1 charged
  });
  it('does not bill during the first hour when five free working days are explicitly configured', () => {
    expect(storage('2026-12-04T04:00:00Z', { freeStorageDays: 5 })).toBe(0);
  });
  it('excludes Saturday and Sunday from explicit five free working days', () => {
    expect(storage('2026-12-10T04:00:00Z', { freeStorageDays: 5 })).toBe(0);
    expect(storage('2026-12-11T04:00:00Z', { freeStorageDays: 5 })).toBe(1);
  });
  it('honors explicitly configured zero free days', () => {
    expect(storage('2026-12-04T04:00:00Z', { freeStorageDays: 0 })).toBe(1);
  });
  it('supports calendar-day storage when configured', () => {
    expect(
      storage('2026-12-07T04:00:00Z', { freeStorageDays: 1, storageDayBasis: 'CALENDAR' }),
    ).toBe(3);
  });
  it('stops accrual at settlement while leaving later operational services billable', () => {
    const visit = {
      id: 'visit',
      gateInAt: new Date('2026-12-04T03:00:00Z'),
      gateOutAt: null,
      inspections: [{ id: 'inspection', status: 'COMPLETED' }],
    };
    const context = {
      visit,
      asOfDate: new Date('2026-12-23T04:00:00Z'),
      storagePaidAt: new Date('2026-12-11T04:00:00Z'),
      freeStorageDays: 5,
    } as unknown as ContainerVisitBillingContext;
    const items = calculator.calculateBillableItems(context);
    expect(items.find((item) => item.serviceCode === 'STORAGE')?.quantity).toBe(1);
    expect(items.some((item) => item.sourceId === 'inspection')).toBe(true);
  });
});
