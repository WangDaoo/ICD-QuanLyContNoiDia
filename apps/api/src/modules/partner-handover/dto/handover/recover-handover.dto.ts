import { Transform } from 'class-transformer';
import { IsIn, IsString, Length } from 'class-validator';

export class RecoverHandoverDto {
  @IsIn(['RETRY', 'CANCEL'])
  action!: 'RETRY' | 'CANCEL';

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(3, 500)
  note!: string;
}
