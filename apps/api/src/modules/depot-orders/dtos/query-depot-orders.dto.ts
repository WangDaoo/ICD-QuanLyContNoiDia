import { Transform } from 'class-transformer';
import { IsEnum, IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { DepotOrderStatus, WorkInstructionType } from '../../../generated/prisma/client';

export const DEPOT_ORDER_SORT_FIELDS = ['createdAt', 'dueDate', 'referenceNumber'] as const;
export type DepotOrderSortField = (typeof DEPOT_ORDER_SORT_FIELDS)[number];

export class QueryDepotOrdersDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(DepotOrderStatus)
  status?: DepotOrderStatus;

  @IsOptional()
  @IsUUID()
  shippingLineId?: string;

  @IsOptional()
  @IsEnum(WorkInstructionType)
  orderType?: WorkInstructionType;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(50)
  referenceNumber?: string;

  @IsOptional()
  @IsIn([...DEPOT_ORDER_SORT_FIELDS])
  override sortBy?: DepotOrderSortField = undefined;
}
