import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { WorkInstructionStatus, WorkInstructionType } from '../../../generated/prisma/enums';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class QueryWorkInstructionsDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(WorkInstructionStatus)
  status?: WorkInstructionStatus;

  @IsOptional()
  @IsEnum(WorkInstructionType)
  wiType?: WorkInstructionType;

  @IsOptional()
  @IsUUID()
  assignedToId?: string;

  @IsOptional()
  @IsUUID()
  containerVisitId?: string;
}
