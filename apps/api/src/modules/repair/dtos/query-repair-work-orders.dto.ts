import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';
import { ContainerRepairStatus } from '../../../generated/prisma/client';

export class QueryRepairWorkOrdersDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  pageSize = 20;

  @IsEnum(ContainerRepairStatus)
  @IsOptional()
  status?: ContainerRepairStatus;
}
