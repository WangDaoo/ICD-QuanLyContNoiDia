import { IsEnum, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { WorkInstructionType } from '../../../generated/prisma/enums';

export class CreateWorkInstructionDto {
  @IsUUID()
  containerVisitId!: string;

  @IsEnum(WorkInstructionType)
  wiType!: WorkInstructionType;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10)
  priority?: number;

  @IsOptional()
  @IsUUID()
  assignedToId?: string;

  @IsOptional()
  @IsUUID()
  targetSlotId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}
