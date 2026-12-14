import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

/** Tab: STUCK = còn Trouble Case OPEN, READY = không còn case OPEN, PRIORITY = cờ ưu tiên (spec §7.2). */
export const TROUBLE_GATE_STATUSES = ['STUCK', 'READY', 'PRIORITY'] as const;
export type TroubleGateStatus = (typeof TROUBLE_GATE_STATUSES)[number];

export const TROUBLE_GATE_SORT_FIELDS = ['troubleGateAt', 'priorityFlag'] as const;
export type TroubleGateSortField = (typeof TROUBLE_GATE_SORT_FIELDS)[number];

export const TROUBLE_GATE_FILTER_MAX_LENGTH = 50;

export class QueryTroubleGateDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn([...TROUBLE_GATE_STATUSES])
  status?: TroubleGateStatus;

  @IsOptional()
  @IsString()
  @MaxLength(TROUBLE_GATE_FILTER_MAX_LENGTH)
  containerNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(TROUBLE_GATE_FILTER_MAX_LENGTH)
  plate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(TROUBLE_GATE_FILTER_MAX_LENGTH)
  checkpointCode?: string;

  @IsOptional()
  @IsIn([...TROUBLE_GATE_SORT_FIELDS])
  override sortBy?: TroubleGateSortField = undefined;
}
