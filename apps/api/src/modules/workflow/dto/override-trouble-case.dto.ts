// src/modules/workflow/dto/override-trouble-case.dto.ts
import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class OverrideTroubleCaseDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'Lý do duyệt vượt phải là chuỗi.' })
  @MinLength(10, { message: 'Lý do duyệt vượt phải có ít nhất 10 ký tự.' })
  @MaxLength(2000, { message: 'Lý do duyệt vượt tối đa 2000 ký tự.' })
  reason!: string;
}
