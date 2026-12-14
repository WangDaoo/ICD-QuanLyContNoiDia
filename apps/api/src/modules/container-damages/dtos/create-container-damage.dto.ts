import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  DamageFace,
  DamageType,
  RepairMethod,
} from '../../../generated/prisma/client';

export class CreateContainerDamageDto {
  @IsUUID()
  containerVisitId!: string;

  @IsOptional()
  @IsUUID()
  eirRecordId?: string;

  @IsEnum(DamageFace)
  face!: DamageFace;

  @IsOptional()
  @IsEnum(DamageType)
  damageType?: DamageType;

  @IsOptional()
  @IsEnum(RepairMethod)
  repairMethod?: RepairMethod;

  @IsOptional()
  @IsString()
  @MaxLength(2)
  @MinLength(2)
  cedexComponent?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2)
  @MinLength(2)
  cedexDamageCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2)
  @MinLength(2)
  cedexRepairCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  position?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  severity?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  photoUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}
