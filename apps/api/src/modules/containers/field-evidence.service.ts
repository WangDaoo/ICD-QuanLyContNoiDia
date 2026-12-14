import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.types';
import { Prisma } from '../../generated/prisma/client';

export type EvidenceKind = 'gate-in' | 'gate-out' | 'inspection' | 'stripping';
export const MAX_JPEG_BYTES = 2 * 1024 * 1024;
export const MAX_JPEG_BASE64 = 4 * Math.ceil(MAX_JPEG_BYTES / 3);

@Injectable()
export class FieldEvidenceService {
  constructor(private readonly prisma: PrismaService) {}

  private async committedVisit(kind: EvidenceKind, targetId: string, icdId: string) {
    if (kind === 'inspection' || kind === 'stripping') {
      const where = { id: targetId, containerVisit: { icdId }, status: 'COMPLETED' as const };
      const select = { containerVisitId: true };
      const row = kind === 'inspection'
        ? await this.prisma.containerInspection.findFirst({where, select})
        : await this.prisma.inYardBooking.findFirst({where: {...where, bookingType: 'STRIPPING'}, select});
      return row?.containerVisitId;
    }
    const condition = kind === 'gate-in' ? {reception: {isNot: null}} : {gateOutAt: {not: null}};
    const visit = await this.prisma.containerVisit.findFirst({
      where: {id: targetId, icdId, ...condition}, select: {id: true},
    });
    return visit?.id;
  }

  async save(kind: EvidenceKind, targetId: string, jpeg: string, actor: AuthenticatedUser) {
    if (typeof jpeg !== 'string' || jpeg.length > MAX_JPEG_BASE64)
      throw new BadRequestException('Ảnh vượt quá giới hạn 2 MiB.');
    const bytes = Buffer.from(jpeg, 'base64');
    if (bytes.length > MAX_JPEG_BYTES || bytes.length < 6 || bytes[0] !== 255 ||
        bytes[1] !== 216 || bytes[2] !== 255 || bytes.at(-2) !== 255 || bytes.at(-1) !== 217) {
      throw new BadRequestException('Chứng từ phải là ảnh JPEG hợp lệ.');
    }
    const visitId = await this.committedVisit(kind, targetId, actor.icdId);
    if (!visitId) throw new NotFoundException('Chưa tìm thấy nghiệp vụ đã hoàn tất trong ICD.');
    const digest = createHash('sha256').update(bytes).digest('hex');
    const where = {visitId_kind_targetId: {visitId, kind, targetId}};
    const select = {id: true, digest: true};
    let row;
    try {
      row = await this.prisma.fieldEvidence.upsert({
        where, select, update: {}, create: {visitId, kind, targetId, digest, jpeg: bytes, actorId: actor.id},
      });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') throw error;
      row = await this.prisma.fieldEvidence.findUniqueOrThrow({where, select});
    }
    if (row.digest !== digest) throw new ConflictException('Nghiệp vụ đã có ảnh chứng từ.');
    return {id: row.id};
  }

  list(visitId: string, actor: AuthenticatedUser) {
    return this.prisma.fieldEvidence.findMany({
      where: {visitId, visit: {icdId:actor.icdId}},
      select: {id:true, kind:true, targetId:true, createdAt:true},
      orderBy: {createdAt:'asc'},
    });
  }

  async read(id: string, actor: AuthenticatedUser) {
    const image = await this.prisma.fieldEvidence.findFirst({
      where: {id, visit: {icdId:actor.icdId}}, select: {jpeg:true},
    });
    if (!image) throw new NotFoundException('Không tìm thấy ảnh chứng từ.');
    return { jpeg: Buffer.from(image.jpeg).toString('base64') };
  }
}
