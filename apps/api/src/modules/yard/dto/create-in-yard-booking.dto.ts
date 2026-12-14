import { IsDateString, IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { InYardBookingType } from '../../../generated/prisma/client';

export class CreateInYardBookingDto {
  @IsEnum(InYardBookingType)
  bookingType!: InYardBookingType;

  @IsDateString()
  scheduledAt!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  conditionNotes?: string;
}
