import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import {
  ContainerConditionCode,
  DamageFace,
  DamageType,
  EirType,
  RepairMethod,
  SealStatus,
} from '../../../generated/prisma/client';

export class CreateContainerDamageInlineDto {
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

export class CreateEirDto {
  @IsUUID()
  containerVisitId!: string;

  @IsEnum(EirType)
  eirType!: EirType;

  @IsOptional()
  @IsEnum(ContainerConditionCode)
  conditionCode?: ContainerConditionCode;

  @IsOptional()
  @IsEnum(SealStatus)
  sealStatus?: SealStatus;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  sealNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  overallNotes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  pdfUrl?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => CreateContainerDamageInlineDto)
  damages?: CreateContainerDamageInlineDto[];
}
