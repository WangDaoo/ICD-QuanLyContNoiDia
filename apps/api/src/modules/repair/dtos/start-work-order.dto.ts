import { IsOptional, IsUUID } from 'class-validator';

export class StartWorkOrderDto {
  @IsUUID()
  @IsOptional()
  assignedToId?: string;
}
