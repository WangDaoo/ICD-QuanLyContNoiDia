import { IsEnum, IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { ReleaseOrderStatus } from '../../../generated/prisma/client';

export const RELEASE_ORDER_SORT_FIELDS = [
  'createdAt',
  'validUntil',
  'authorizedAt',
  'referenceNumber',
] as const;
export type ReleaseOrderSortField = (typeof RELEASE_ORDER_SORT_FIELDS)[number];
export const RELEASE_ORDER_FILTER_MAX_LENGTH = 50;

export class QueryReleaseOrdersDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(ReleaseOrderStatus)
  status?: ReleaseOrderStatus;

  @IsOptional()
  @IsUUID()
  consigneeId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(RELEASE_ORDER_FILTER_MAX_LENGTH)
  referenceNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(RELEASE_ORDER_FILTER_MAX_LENGTH)
  containerNumber?: string;

  @IsOptional()
  @IsIn([...RELEASE_ORDER_SORT_FIELDS])
  override sortBy?: ReleaseOrderSortField = undefined;
}
