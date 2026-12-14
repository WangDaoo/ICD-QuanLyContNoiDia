// apps/api/src/modules/truck-appointments/dtos/query-truck-appointments.dto.ts
import { IsDateString, IsEnum, IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { AppointmentDirection, AppointmentStatus } from '../../../generated/prisma/enums';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export const TRUCK_APPOINTMENT_SORT_FIELDS = ['slotStart', 'createdAt', 'plateNumber'] as const;
export type TruckAppointmentSortField = (typeof TRUCK_APPOINTMENT_SORT_FIELDS)[number];
export const TRUCK_APPOINTMENT_FILTER_MAX_LENGTH = 50;

export class QueryTruckAppointmentsDto extends PaginationQueryDto {
  @IsOptional()
  @IsDateString()
  dateFrom?: string;

  @IsOptional()
  @IsDateString()
  dateTo?: string;

  @IsOptional()
  @IsUUID()
  transporterId?: string;

  @IsOptional()
  @IsEnum(AppointmentStatus)
  status?: AppointmentStatus;

  @IsOptional()
  @IsEnum(AppointmentDirection)
  direction?: AppointmentDirection;

  /** Biển số — `plateNumber contains`. */
  @IsOptional()
  @IsString()
  @MaxLength(TRUCK_APPOINTMENT_FILTER_MAX_LENGTH)
  plate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(TRUCK_APPOINTMENT_FILTER_MAX_LENGTH)
  containerNumber?: string;

  /** Không gửi → giữ thứ tự cũ `slotStart asc` (spec §5.1). */
  @IsOptional()
  @IsIn([...TRUCK_APPOINTMENT_SORT_FIELDS])
  override sortBy?: TruckAppointmentSortField = undefined;
}
