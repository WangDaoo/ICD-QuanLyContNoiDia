import { IsDateString, IsEnum, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { WorkInstructionType } from '../../../generated/prisma/client';
import { Type } from 'class-transformer';

export class CreateDepotOrderDto {
  @IsUUID()
  shippingLineId!: string;

  @IsEnum(WorkInstructionType)
  orderType!: WorkInstructionType;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10000)
  quantity?: number;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  referenceNumber?: string;

  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}
