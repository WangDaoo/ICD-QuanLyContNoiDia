import { Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export class CreateReleaseOrderItemDto {
  @IsOptional()
  @IsString()
  @MaxLength(15)
  containerNumber?: string;

  @IsOptional()
  @IsUUID()
  containerVisitId?: string;
}

export class CreateReleaseOrderDto {
  @IsUUID()
  consigneeId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  referenceNumber?: string;

  @IsOptional()
  @IsDateString()
  validUntil?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateReleaseOrderItemDto)
  items?: CreateReleaseOrderItemDto[];
}
