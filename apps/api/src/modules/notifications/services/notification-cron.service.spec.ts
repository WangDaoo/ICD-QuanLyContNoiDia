import { NotificationCronService } from './notification-cron.service';

it('warns each active local operator/manager separately near the configured free day limit', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-12-03T08:00:00Z'));
  try {
    const db = {
      icdSite: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            { id: 'site', settings: [{ key: 'BILLING_FREE_STORAGE_DAYS', value: '3' }] },
          ]),
      },
      containerVisit: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'visit',
            gateInAt: new Date('2026-12-02T08:00:00Z'),
            category: 'IMPORT',
            container: { containerNumber: 'CONT', type: 'DRY' },
          },
          {
            id: 'old',
            gateInAt: new Date('2026-11-02T08:00:00Z'),
            category: 'IMPORT',
            container: { containerNumber: 'OLD', type: 'DRY' },
          },
        ]),
      },
      user: { findMany: jest.fn().mockResolvedValue([{ id: 'userA' }, { id: 'userB' }]) },
    };
    const trigger = { emitNotification: jest.fn() };
    await new NotificationCronService(
      db as never,
      {} as never,
      trigger as never,
    ).handleFreeStorageExpiringCheck();
    expect(db.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          icdId: 'site',
          active: true,
          roles: {
            some: {
              role: { active: true, code: { in: ['OPERATOR', 'MANAGER'] } },
            },
          },
        },
      }),
    );
    expect(trigger.emitNotification.mock.calls.map(([event]) => event.recipientUserId)).toEqual([
      'userA',
      'userB',
    ]);
    expect(
      new Set(trigger.emitNotification.mock.calls.map(([event]) => event.dedupeKey)).size,
    ).toBe(2);
    expect(trigger.emitNotification.mock.calls[0]?.[0]).toMatchObject({
      type: 'FREE_STORAGE_EXPIRING',
      sourceId: 'visit',
      dataJson: { daysRemaining: 1 },
    });
  } finally {
    jest.useRealTimers();
  }
});
