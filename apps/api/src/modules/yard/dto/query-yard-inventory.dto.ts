// src/modules/yard/dto/query-yard-inventory.dto.ts
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import {
  YARD_INVENTORY_ROW_STATUSES,
  YARD_INVENTORY_SORT_FIELDS,
  type YardInventoryRowStatus,
  type YardInventorySortField,
} from '../inventory/yard-inventory.types';

export class QueryYardInventoryDto extends PaginationQueryDto {
  override pageSize = 50;

  @IsOptional()
  @IsIn(YARD_INVENTORY_SORT_FIELDS)
  override sortBy?: YardInventorySortField = 'dwellDays';

  @IsOptional()
  @IsString()
  @MaxLength(20)
  search?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  blockCode?: string;

  @IsOptional()
  @IsUUID()
  zoneId?: string;

  @IsOptional()
  @IsIn(YARD_INVENTORY_ROW_STATUSES)
  status?: YardInventoryRowStatus;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (value === 'true' || value === true) return true;
    if (value === 'false' || value === false) return false;
    return value;
  })
  @IsBoolean()
  overstay?: boolean;
}
