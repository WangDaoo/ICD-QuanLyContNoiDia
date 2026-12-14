import { TariffService } from './tariff.service';
import { TariffPolicy } from '../policies/tariff.policy';
import type { PrismaService } from '../../../database/prisma.service';

describe('explicit tariff selection', () => {
  const targetDate = new Date('2026-12-03T03:00:00Z');
  const active = {
    id: 'selected',
    icdId: 'site',
    status: 'ACTIVE',
    effectiveFrom: new Date('2026-12-01T00:00:00Z'),
    effectiveTo: null as Date | null,
    rules: [],
  };
  function fixture(overrides: Partial<typeof active>) {
    const db = { tariff: { findFirst: jest.fn(async () => ({ ...active, ...overrides })) } };
    return { db, service: new TariffService(db as unknown as PrismaService, new TariffPolicy()) };
  }

  it.each([
    { status: 'DRAFT' },
    { status: 'RETIRED' },
    { effectiveFrom: new Date('2026-12-04T00:00:00Z') },
    { effectiveTo: new Date('2026-12-02T23:59:59Z') },
  ])(
    'rejects a selected tariff outside the active effective range without falling back: %j',
    async (overrides) => {
      const f = fixture(overrides);
      await expect(
        f.service.getActiveTariffForDate('site', targetDate, 'selected'),
      ).rejects.toMatchObject({ response: { code: 'BILLING_CONFIGURATION_MISSING' } });
      expect(f.db.tariff.findFirst).toHaveBeenCalledTimes(1);
    },
  );

  it('accepts an ACTIVE selected tariff at the inclusive effective boundaries', async () => {
    const f = fixture({ effectiveFrom: targetDate, effectiveTo: targetDate });
    expect((await f.service.getActiveTariffForDate('site', targetDate, 'selected')).id).toBe(
      'selected',
    );
  });
});
