import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { ContainerConditionCode, SealStatus } from '../../../generated/prisma/client';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class ConfirmGateOutDto {
  @IsUUID()
  visitId!: string;

  /**
   * Mobile gửi lại chính QR token đã scan.
   *
   * Backend dùng QR token để lookup Gate Pass và cross-check visitId.
   */
  @Transform(trim)
  @IsString()
  @MinLength(20)
  @MaxLength(512)
  qrToken!: string;

  /** EIR GATE_OUT: tình trạng container lúc ra cổng (bỏ trống = `SOUND`). */
  @IsOptional()
  @IsEnum(ContainerConditionCode)
  conditionCode?: ContainerConditionCode;

  /** EIR GATE_OUT: tình trạng seal (bỏ trống = `NOT_APPLICABLE`). */
  @IsOptional()
  @IsEnum(SealStatus)
  sealStatus?: SealStatus;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(50)
  sealNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  overallNotes?: string;
}
