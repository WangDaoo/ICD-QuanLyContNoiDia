import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
  IsArray,
  ArrayMinSize,
} from 'class-validator';
import { Type } from 'class-transformer';
import { RepairStandard } from '../../../generated/prisma/client';
import { CreateRepairEstimateItemDto } from './create-repair-estimate-item.dto';

export class CreateRepairEstimateDto {
  @IsUUID()
  @IsNotEmpty()
  containerVisitId!: string;

  @IsEnum(RepairStandard)
  @IsOptional()
  repairStandard?: RepairStandard;

  @IsString()
  @IsOptional()
  @MaxLength(3)
  currency?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @ArrayMinSize(0)
  @Type(() => CreateRepairEstimateItemDto)
  @IsOptional()
  items?: CreateRepairEstimateItemDto[];
}
