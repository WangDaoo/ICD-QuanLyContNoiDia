import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class RejectRepairEstimateDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason!: string;
}
