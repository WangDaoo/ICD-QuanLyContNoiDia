// src/modules/settings/setting.service.ts
import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  isOperationalSetting,
  operationalSettings,
  settingDefault,
  validateSettingValue,
} from './operational-settings';

@Injectable()
export class SettingService {
  constructor(private readonly prisma: PrismaService) {}

  async findMany(icdId: string) {
    const rows = await this.prisma.icdSetting.findMany({
      where: { icdId },
      orderBy: { key: 'asc' },
      select: { key: true, value: true, valueType: true },
    });

    return {
      data: rows.map((row) => ({
        ...row,
        type: isOperationalSetting(row.key) ? operationalSettings[row.key].type : null,
      })),
    };
  }

  async reset(icdId: string, key: string) {
    if (key === 'FREE_STORAGE_DAYS') key = 'BILLING_FREE_STORAGE_DAYS';
    if (!isOperationalSetting(key)) {
      throw new BadRequestException('Chỉ có thể khôi phục cấu hình vận hành có giá trị mặc định.');
    }
    await this.prisma.icdSetting.deleteMany({ where: { icdId, key } });
    return { data: { key, value: settingDefault(key) } };
  }

  async update(icdId: string, key: string, value: string, updatedBy: string) {
    if (key === 'FREE_STORAGE_DAYS') key = 'BILLING_FREE_STORAGE_DAYS';
    if (isOperationalSetting(key)) validateSettingValue(key, value);
    return this.prisma.icdSetting.upsert({
      where: { icdId_key: { icdId, key } },
      create: { icdId, key, value, valueType: 'STRING', updatedBy },
      update: { value, updatedBy },
      select: { key: true, value: true, valueType: true, updatedAt: true },
    });
  }
}
