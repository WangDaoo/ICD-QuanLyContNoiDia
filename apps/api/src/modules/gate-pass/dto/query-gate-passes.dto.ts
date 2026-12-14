// apps/api/src/modules/gate-pass/dto/query-gate-passes.dto.ts
import { IsDateString, IsEnum, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { GatePassStatus } from '../../../generated/prisma/client';

export const GATE_PASS_SORT_FIELDS = ['issuedAt', 'expiresAt', 'usedAt', 'code'] as const;
export type GatePassSortField = (typeof GATE_PASS_SORT_FIELDS)[number];
export const GATE_PASS_FILTER_MAX_LENGTH = 50;

export class QueryGatePassesDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(GatePassStatus)
  status?: GatePassStatus;

  @IsOptional()
  @IsString()
  @MaxLength(GATE_PASS_FILTER_MAX_LENGTH)
  code?: string;

  /** `containerVisit.container.containerNumber contains`. */
  @IsOptional()
  @IsString()
  @MaxLength(GATE_PASS_FILTER_MAX_LENGTH)
  containerNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(GATE_PASS_FILTER_MAX_LENGTH)
  vehiclePlate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(GATE_PASS_FILTER_MAX_LENGTH)
  receiverName?: string;

  @IsOptional()
  @IsDateString()
  issuedFrom?: string;

  @IsOptional()
  @IsDateString()
  issuedTo?: string;

  /** Không gửi → `issuedAt` theo `sortOrder` (mặc định desc). */
  @IsOptional()
  @IsIn([...GATE_PASS_SORT_FIELDS])
  override sortBy?: GatePassSortField = undefined;
}
