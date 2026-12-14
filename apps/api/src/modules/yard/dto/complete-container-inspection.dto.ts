import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { ContainerInspectionResult } from '../../../generated/prisma/client';

export class CompleteContainerInspectionDto {
  @IsEnum(ContainerInspectionResult)
  result!: ContainerInspectionResult;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}
