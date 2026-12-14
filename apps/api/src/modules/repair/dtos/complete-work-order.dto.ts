import { IsOptional, IsString, MaxLength } from 'class-validator';

export class CompleteWorkOrderDto {
  @IsString()
  @IsOptional()
  @MaxLength(2000)
  technicianNotes?: string;
}
