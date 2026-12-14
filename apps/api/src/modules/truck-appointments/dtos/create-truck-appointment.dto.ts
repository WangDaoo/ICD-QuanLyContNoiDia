import { IsDateString, IsEnum, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { AppointmentDirection } from '../../../generated/prisma/enums';

export class CreateTruckAppointmentDto {
  @IsDateString()
  slotStart!: string;

  @IsDateString()
  slotEnd!: string;

  @IsOptional()
  @IsUUID()
  transporterId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  plateNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(15)
  containerNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @IsOptional()
  @IsEnum(AppointmentDirection)
  direction?: AppointmentDirection;

  @IsOptional()
  @IsUUID()
  releaseOrderId?: string;
}
