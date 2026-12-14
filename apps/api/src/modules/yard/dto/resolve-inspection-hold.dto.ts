import { IsString, Matches, MaxLength } from 'class-validator';

export class ResolveInspectionHoldDto {
  @IsString()
  @Matches(/\S/, { message: 'Cần ghi rõ lý do giải tỏa HOLD.' })
  @MaxLength(2000)
  reason!: string;
}
