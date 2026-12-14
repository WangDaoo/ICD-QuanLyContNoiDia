import { IsEnum, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { ContainerSize, ContainerType, TariffDirection } from '../../../generated/prisma/client';

export class AddTariffRuleDto {
  @IsString()
  @IsNotEmpty()
  serviceTypeId!: string;

  @IsEnum(ContainerSize)
  @IsOptional()
  containerSize?: ContainerSize;

  @IsEnum(ContainerType)
  @IsOptional()
  containerType?: ContainerType;

  @IsNumber()
  @Min(0)
  @Max(999999999999.99)
  unitPrice!: number;

  @IsString()
  @IsOptional()
  @MaxLength(3)
  currency?: string;

  @IsEnum(TariffDirection)
  @IsOptional()
  direction?: TariffDirection;

  @IsInt()
  @Min(0)
  @IsOptional()
  freeDays?: number;

  @IsUUID()
  @IsOptional()
  consigneeId?: string;
}
