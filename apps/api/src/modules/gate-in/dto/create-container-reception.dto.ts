import { Transform, Type } from 'class-transformer';
import { IsEnum, IsNumber, IsOptional, IsString, IsUUID, MaxLength, Min, MinLength } from 'class-validator';
import { ContainerConditionCode } from '../../../generated/prisma/client';

const LEGACY_CONDITION_CODES: Readonly<Record<string, ContainerConditionCode>> = {
  GOOD: ContainerConditionCode.SOUND,
  OK: ContainerConditionCode.SOUND,
  DIRTY: ContainerConditionCode.MINOR_DAMAGE,
  SEAL_BROKEN: ContainerConditionCode.MINOR_DAMAGE,
  DAMAGED: ContainerConditionCode.MAJOR_DAMAGE,
};

export function normalizeLegacyConditionCode(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const code = value.trim().toUpperCase();
  return LEGACY_CONDITION_CODES[code] ?? code;
}

export class CreateContainerReceptionDto {
  /**
   * Batch 11 primary workflow bắt buộc
   * Container phải thuộc Truck Visit đã ARRIVED.
   */
  @IsUUID()
  truckVisitId!: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  actualSeal!: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({
    maxDecimalPlaces: 3,
  })
  @Min(0.001)
  actualWeight?: number;

  /**
   * Legacy mobile builds gửi GOOD / DIRTY / DAMAGED / SEAL_BROKEN — map sang enum mới
   * để bản app cũ không bị 400 sau khi conditionCode chuyển sang ContainerConditionCode.
   */
  @IsOptional()
  @Transform(({ value }) => normalizeLegacyConditionCode(value))
  @IsEnum(ContainerConditionCode)
  conditionCode?: ContainerConditionCode;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(2000)
  conditionNotes?: string;

  /**
   * Reference ảnh do upload layer sinh.
   *
   * Không gửi binary/base64 vào JSON này.
   */
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  photoRef?: string;
}
