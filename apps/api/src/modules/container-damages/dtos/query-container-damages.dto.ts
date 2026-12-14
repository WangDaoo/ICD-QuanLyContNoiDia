import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { DamageFace } from '../../../generated/prisma/client';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class QueryContainerDamagesDto extends PaginationQueryDto {
  @IsOptional()
  @IsUUID()
  containerVisitId?: string;

  @IsOptional()
  @IsUUID()
  eirRecordId?: string;

  @IsOptional()
  @IsEnum(DamageFace)
  face?: DamageFace;
}
