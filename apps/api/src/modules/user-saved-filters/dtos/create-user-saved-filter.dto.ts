import { Transform } from 'class-transformer';
import { IsIn, IsObject, IsString, MaxLength, MinLength } from 'class-validator';

const ALLOWED_VIEWS = ['containers', 'work-queue', 'truck-visits'] as const;
export type SavedFilterView = (typeof ALLOWED_VIEWS)[number];

export class CreateUserSavedFilterDto {
  @IsIn(ALLOWED_VIEWS)
  view!: SavedFilterView;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name!: string;

  @IsObject()
  filterJson!: Record<string, unknown>;
}
