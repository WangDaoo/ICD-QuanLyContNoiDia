// src/modules/settings/setting.service.spec.ts
import { BadRequestException } from '@nestjs/common';
import { SettingService } from './setting.service';

type Row = { key: string; value: string; valueType: string };

function setup(rows: Row[] = []) {
  const prisma = {
    icdSetting: {
      findMany: jest.fn().mockResolvedValue(rows),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      upsert: jest.fn().mockImplementation(({ create }: { create: { key: string; value: string } }) =>
        Promise.resolve({
          key: create.key,
          value: create.value,
          valueType: 'STRING',
          updatedAt: new Date('2026-12-09T00:00:00.000Z'),
        }),
      ),
    },
  };
  return { prisma, service: new SettingService(prisma as never) };
}

describe('SettingService', () => {
  it('rejects out-of-range integer operational settings without writing', async () => {
    const { prisma, service } = setup();
    await expect(service.update('icd-1', 'GATE_PASS_TTL_HOURS', '169', 'user-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.update('icd-1', 'GATE_IN_SLA_MINUTES', '-1', 'user-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.icdSetting.upsert).not.toHaveBeenCalled();
  });

  it('validates boolean, datetime and grace settings by type', async () => {
    const { prisma, service } = setup();
    await expect(service.update('icd-1', 'WORKFLOW_REQUIRE_REPAIR', 'yes', 'user-1')).rejects.toMatchObject({
      response: { code: 'SETTING_VALUE_INVALID' },
    });
    await expect(service.update('icd-1', 'WORKFLOW_ENFORCED_SINCE', 'abc', 'user-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.update('icd-1', 'APPOINTMENT_GRACE_MINUTES', '1441', 'user-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.icdSetting.upsert).not.toHaveBeenCalled();

    await service.update('icd-1', 'WORKFLOW_REQUIRE_REPAIR', 'false', 'user-1');
    await service.update('icd-1', 'WORKFLOW_ENFORCED_SINCE', '2026-12-09T00:00:00.000Z', 'user-1');
    expect(prisma.icdSetting.upsert).toHaveBeenCalledTimes(2);
  });

  it('resets operational settings to their typed defaults', async () => {
    const { prisma, service } = setup();
    await expect(service.reset('icd-1', 'GATE_PASS_TTL_HOURS')).resolves.toEqual({
      data: { key: 'GATE_PASS_TTL_HOURS', value: '24' },
    });
    expect(prisma.icdSetting.deleteMany).toHaveBeenCalledWith({
      where: { icdId: 'icd-1', key: 'GATE_PASS_TTL_HOURS' },
    });
    await expect(service.reset('icd-1', 'WORKFLOW_REQUIRE_REPAIR')).resolves.toEqual({
      data: { key: 'WORKFLOW_REQUIRE_REPAIR', value: 'true' },
    });
    await expect(service.reset('icd-1', 'WORKFLOW_ENFORCED_SINCE')).resolves.toEqual({
      data: { key: 'WORKFLOW_ENFORCED_SINCE', value: '' },
    });
    await expect(service.reset('icd-1', 'OTHER')).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.icdSetting.deleteMany).toHaveBeenCalledTimes(3);
  });

  it('lists settings with their declared type', async () => {
    const { service } = setup([
      { key: 'billing.currency', value: 'VND', valueType: 'STRING' },
      { key: 'WORKFLOW_REQUIRE_REPAIR', value: 'true', valueType: 'STRING' },
      { key: 'APPOINTMENT_GRACE_MINUTES', value: '60', valueType: 'STRING' },
    ]);
    await expect(service.findMany('icd-1')).resolves.toEqual({
      data: [
        { key: 'billing.currency', value: 'VND', valueType: 'STRING', type: null },
        { key: 'WORKFLOW_REQUIRE_REPAIR', value: 'true', valueType: 'STRING', type: 'boolean' },
        { key: 'APPOINTMENT_GRACE_MINUTES', value: '60', valueType: 'STRING', type: 'integer' },
      ],
    });
  });

  it('upserts free-form settings without type validation', async () => {
    const { prisma, service } = setup();
    await expect(service.update('icd-1', 'billing.currency', 'USD', 'user-1')).resolves.toMatchObject({
      key: 'billing.currency',
      value: 'USD',
    });
    expect(prisma.icdSetting.upsert).toHaveBeenCalledWith({
      where: { icdId_key: { icdId: 'icd-1', key: 'billing.currency' } },
      create: { icdId: 'icd-1', key: 'billing.currency', value: 'USD', valueType: 'STRING', updatedBy: 'user-1' },
      update: { value: 'USD', updatedBy: 'user-1' },
      select: { key: true, value: true, valueType: true, updatedAt: true },
    });
  });
});
