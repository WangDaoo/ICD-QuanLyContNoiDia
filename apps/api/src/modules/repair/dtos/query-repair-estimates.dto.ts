import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { ContainerRepairStatus, RepairEstimateStatus } from '../../../generated/prisma/client';

export class QueryRepairEstimatesDto extends PaginationQueryDto {
  @IsEnum(RepairEstimateStatus)
  @IsOptional()
  status?: RepairEstimateStatus;

  @IsUUID()
  @IsOptional()
  containerVisitId?: string;

  @IsEnum(ContainerRepairStatus)
  @IsOptional()
  workOrderStatus?: ContainerRepairStatus;
}
