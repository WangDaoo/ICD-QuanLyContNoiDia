import { IsEnum, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { DepotOrderStatus } from '../../../generated/prisma/client';

export class QueryDepotOrdersDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(DepotOrderStatus)
  status?: DepotOrderStatus;

  @IsOptional()
  @IsUUID()
  shippingLineId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  referenceNumber?: string;
}
