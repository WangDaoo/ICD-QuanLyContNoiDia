import { Transform } from 'class-transformer';

import {
  IsEnum,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

import { PaginationQueryDto } from '../../../../common/dto/pagination-query.dto';
import { ManifestStatus } from '../../../../generated/prisma/client';

export const MANIFEST_SORT_FIELDS = ['createdAt', 'eta', 'manifestNo'] as const;
export type ManifestSortField = (typeof MANIFEST_SORT_FIELDS)[number];
export const MANIFEST_FILTER_MAX_LENGTH = 50;

export class QueryManifestsDto extends PaginationQueryDto {
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(150)
  search?: string;

  @IsOptional()
  @IsEnum(ManifestStatus)
  status?: ManifestStatus;

  @IsOptional()
  @IsUUID()
  shippingLineId?: string;

  @IsOptional()
  @IsISO8601()
  etaFrom?: string;

  @IsOptional()
  @IsISO8601()
  etaTo?: string;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(MANIFEST_FILTER_MAX_LENGTH)
  manifestNo?: string;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(MANIFEST_FILTER_MAX_LENGTH)
  vessel?: string;

  @IsOptional()
  @IsIn([...MANIFEST_SORT_FIELDS])
  override sortBy?: ManifestSortField = undefined;
}
