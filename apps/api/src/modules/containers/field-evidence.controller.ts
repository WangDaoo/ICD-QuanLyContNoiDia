import { Body, Controller, Get, Header, Param, ParseUUIDPipe, Post, UseInterceptors } from '@nestjs/common';
import { NoFilesInterceptor } from '@nestjs/platform-express';
import { IsBase64, IsString, MaxLength } from 'class-validator';
import { PERMISSION_CODES as P } from '../../common/constants/permission-codes.constants';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.types';
import { FieldEvidenceService, MAX_JPEG_BASE64 } from './field-evidence.service';

class EvidenceUpload {
  @IsString()
  @IsBase64()
  @MaxLength(MAX_JPEG_BASE64)
  jpeg!: string;
}

const EvidenceUploadInterceptor = NoFilesInterceptor({
  limits: {fields: 1, files: 0, parts: 2, fieldSize: MAX_JPEG_BASE64 + 1, fieldNameSize: 32},
});

@Controller('field-evidence')
export class FieldEvidenceController {
  constructor(private readonly evidence: FieldEvidenceService) {}

  @Post('gate-in/:id')
  @Permissions(P.GATE_IN_CREATE)
  @UseInterceptors(EvidenceUploadInterceptor)
  gateIn(@Param('id', ParseUUIDPipe) id: string, @Body() body: EvidenceUpload, @CurrentUser() actor: AuthenticatedUser) {
    return this.evidence.save('gate-in', id, body.jpeg, actor);
  }

  @Post('gate-out/:id')
  @Permissions(P.GATE_PASS_USE)
  @UseInterceptors(EvidenceUploadInterceptor)
  gateOut(@Param('id', ParseUUIDPipe) id: string, @Body() body: EvidenceUpload, @CurrentUser() actor: AuthenticatedUser) {
    return this.evidence.save('gate-out', id, body.jpeg, actor);
  }

  @Post('inspection/:id')
  @Permissions(P.YARD_INSPECT)
  @UseInterceptors(EvidenceUploadInterceptor)
  inspection(@Param('id', ParseUUIDPipe) id: string, @Body() body: EvidenceUpload, @CurrentUser() actor: AuthenticatedUser) {
    return this.evidence.save('inspection', id, body.jpeg, actor);
  }

  @Post('stripping/:id')
  @Permissions(P.YARD_BOOKING)
  @UseInterceptors(EvidenceUploadInterceptor)
  stripping(@Param('id', ParseUUIDPipe) id: string, @Body() body: EvidenceUpload, @CurrentUser() actor: AuthenticatedUser) {
    return this.evidence.save('stripping', id, body.jpeg, actor);
  }

  @Get('visits/:id')
  @Header('Cache-Control', 'private, no-store')
  @Permissions(P.CONTAINER_READ)
  list(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.evidence.list(id, actor);
  }

  @Get(':id')
  @Header('Cache-Control', 'private, no-store')
  @Permissions(P.CONTAINER_READ)
  read(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.evidence.read(id, actor);
  }
}
