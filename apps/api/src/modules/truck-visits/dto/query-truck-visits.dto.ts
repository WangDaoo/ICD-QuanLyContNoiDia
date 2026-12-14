import { IsEnum, IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { TruckVisitStatus, TruckVisitType } from '../../../generated/prisma/client';

export const TRUCK_VISIT_SORT_FIELDS = [
  'createdAt',
  'appointmentAt',
  'arrivedAt',
  'visitCode',
  'vehiclePlate',
] as const;
export type TruckVisitSortField = (typeof TRUCK_VISIT_SORT_FIELDS)[number];
export const TRUCK_VISIT_FILTER_MAX_LENGTH = 50;

export class QueryTruckVisitsDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(TruckVisitStatus)
  status?: TruckVisitStatus;

  @IsOptional()
  @IsEnum(TruckVisitType)
  visitType?: TruckVisitType;

  @IsOptional()
  @IsUUID('4')
  transporterId?: string;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsString()
  @MaxLength(TRUCK_VISIT_FILTER_MAX_LENGTH)
  visitCode?: string;

  /** Matches the tractor plate or the trailer plate. */
  @IsOptional()
  @IsString()
  @MaxLength(TRUCK_VISIT_FILTER_MAX_LENGTH)
  plate?: string;

  /** Matches the driver name or the driver phone. */
  @IsOptional()
  @IsString()
  @MaxLength(TRUCK_VISIT_FILTER_MAX_LENGTH)
  driver?: string;

  @IsOptional()
  @IsString()
  @MaxLength(TRUCK_VISIT_FILTER_MAX_LENGTH)
  containerNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(TRUCK_VISIT_FILTER_MAX_LENGTH)
  gateLane?: string;

  @IsOptional()
  @IsIn([...TRUCK_VISIT_SORT_FIELDS])
  override sortBy?: TruckVisitSortField = undefined;
}
