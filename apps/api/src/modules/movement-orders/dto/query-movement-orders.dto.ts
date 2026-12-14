import { IsEnum, IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { MovementOrderStatus } from '../../../generated/prisma/client';

export const MOVEMENT_ORDER_SORT_FIELDS = ['createdAt', 'expiresAt', 'authorizedAt'] as const;
export type MovementOrderSortField = (typeof MOVEMENT_ORDER_SORT_FIELDS)[number];
export const MOVEMENT_ORDER_FILTER_MAX_LENGTH = 50;

export class QueryMovementOrdersDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(MovementOrderStatus)
  status?: MovementOrderStatus;

  @IsOptional()
  @IsUUID('4')
  containerVisitId?: string;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsString()
  @MaxLength(MOVEMENT_ORDER_FILTER_MAX_LENGTH)
  containerNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(MOVEMENT_ORDER_FILTER_MAX_LENGTH)
  manifestNo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(MOVEMENT_ORDER_FILTER_MAX_LENGTH)
  hblNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(MOVEMENT_ORDER_FILTER_MAX_LENGTH)
  consigneeName?: string;

  @IsOptional()
  @IsIn([...MOVEMENT_ORDER_SORT_FIELDS])
  override sortBy?: MovementOrderSortField = undefined;
}
