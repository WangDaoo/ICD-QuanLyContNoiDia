import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import { DamageFace, DamageType, RepairMethod } from '../../../generated/prisma/client';

export class CreateRepairEstimateItemDto {
  @IsEnum(DamageFace)
  @IsNotEmpty()
  face!: DamageFace;

  @IsEnum(DamageType)
  @IsOptional()
  damageType?: DamageType;

  @IsEnum(RepairMethod)
  @IsOptional()
  repairMethod?: RepairMethod;

  @IsString()
  @IsOptional()
  @MaxLength(2)
  cedexComponent?: string;

  @IsString()
  @IsOptional()
  @MaxLength(2)
  cedexDamageCode?: string;

  @IsString()
  @IsOptional()
  @MaxLength(2)
  cedexRepairCode?: string;

  @IsUUID()
  @IsOptional()
  containerDamageId?: string;

  @IsInt()
  @Min(1)
  @Type(() => Number)
  @IsOptional()
  quantity?: number;

  @IsNumber()
  @Min(0)
  @Type(() => Number)
  unitCost!: number;

  @IsString()
  @IsOptional()
  notes?: string;
}
