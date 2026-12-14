import { IsEnum, IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { ContainerConditionCode, EirType } from '../../../generated/prisma/client';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export const EIR_SORT_FIELDS = ['createdAt', 'conditionCode'] as const;
export type EirSortField = (typeof EIR_SORT_FIELDS)[number];

export class QueryEirDto extends PaginationQueryDto {
  /**
   * Một phần số container (spec §7.1) — lọc `contains`, không phân biệt hoa thường.
   */
  @IsOptional()
  @IsString()
  @MaxLength(11)
  @Matches(/^[A-Z0-9]*$/i, { message: 'Số container không hợp lệ.' })
  containerNumber?: string;

  /**
   * Lọc theo containerVisitId (UUID) — dùng cho mobile listEirForVisit
   */
  @IsOptional()
  @IsUUID()
  containerVisitId?: string;

  @IsOptional()
  @IsEnum(EirType)
  eirType?: EirType;

  @IsOptional()
  @IsEnum(ContainerConditionCode)
  conditionCode?: ContainerConditionCode;

  /**
   * Lọc theo ngày tạo từ (ISO 8601, UTC)
   */
  @IsOptional()
  @IsString()
  @MaxLength(30)
  fromDate?: string;

  /**
   * Lọc theo ngày tạo đến (ISO 8601, UTC)
   */
  @IsOptional()
  @IsString()
  @MaxLength(30)
  toDate?: string;

  @IsOptional()
  @IsIn([...EIR_SORT_FIELDS])
  override sortBy?: EirSortField = undefined;
}
