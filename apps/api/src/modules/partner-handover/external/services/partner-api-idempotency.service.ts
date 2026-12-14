import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '../../../../generated/prisma/client';
import { IDEMPOTENCY_KEY_PATTERN } from '../constants/partner-api.constants';
import type { PartnerApiPrincipal } from '../types/partner-api.types';
import { redactPartnerApiPayload } from '../utils/partner-api-redaction.util';
import { hashPartnerRequest } from '../utils/partner-request-hash.util';

export type IdempotencyCheckResult =
  | {
      mode: 'EXECUTE';
      logId: string;
      requestHash: string;
    }
  | {
      mode: 'REPLAY';
      response: unknown;
      httpStatus: number;
    };

@Injectable()
export class PartnerApiIdempotencyService {
  assertValidKey(idempotencyKey: string | undefined): string {
    if (!idempotencyKey) {
      throw new BadRequestException({
        code: 'IDEMPOTENCY_KEY_REQUIRED',
        message: 'Idempotency-Key header is required for this operation.',
      });
    }

    if (!IDEMPOTENCY_KEY_PATTERN.test(idempotencyKey)) {
      throw new BadRequestException({
        code: 'INVALID_IDEMPOTENCY_KEY',
        message:
          'Idempotency-Key format is invalid. Must be 8-200 characters matching [A-Za-z0-9._:-].',
      });
    }

    return idempotencyKey;
  }

  async reserveOrReplay(
    input: {
      principal: PartnerApiPrincipal;
      endpoint: string;
      method: string;
      idempotencyKey: string;
      body: unknown;
      requestId: string;
    },
    tx: Prisma.TransactionClient,
  ): Promise<IdempotencyCheckResult> {
    const { principal, endpoint, method, idempotencyKey, body, requestId } = input;

    const requestHash = hashPartnerRequest(body);

    const where = {
      partnerApiClientId: principal.clientId,
      endpoint,
      idempotencyKey,
    };
    let existingLog = await tx.partnerApiLog.findFirst({ where });

    if (!existingLog) {
      try {
        const created = await tx.partnerApiLog.create({
          data: {
            ...where,
            method: method.toUpperCase(),
            requestHash,
            requestBodyRedacted: redactPartnerApiPayload(body),
            httpStatus: 0,
            requestId,
          },
          select: { id: true },
        });
        return { mode: 'EXECUTE', logId: created.id, requestHash };
      } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
          throw error;
        }
        // READ COMMITTED sees the winner if an older writer raced our reservation.
        existingLog = await tx.partnerApiLog.findFirst({ where });
        if (!existingLog) throw error;
      }
    }

    if (existingLog) {
      if (existingLog.requestHash && existingLog.requestHash !== requestHash) {
        throw new ConflictException({
          code: 'IDEMPOTENCY_CONFLICT',
          message: 'Idempotency-Key reuse detected with different payload parameters.',
        });
      }

      if (!existingLog.completedAt || existingLog.responseBodyRedacted === null) {
        // New reservations never commit unfinished. An old orphan can already
        // have applied its business action, so require reconciliation, not retry.
        const response = {
          request_id: existingLog.requestId,
          error_code: 'IDEMPOTENCY_OUTCOME_UNKNOWN',
          message:
            'Không xác định được kết quả yêu cầu cũ. Cần đối soát bàn giao trước khi gửi yêu cầu mới.',
          details: null,
        };
        await tx.partnerApiLog.update({
          where: { id: existingLog.id },
          data: {
            httpStatus: 409,
            businessStatus: 'FAILED',
            errorCode: response.error_code,
            responseBodyRedacted: response,
            completedAt: new Date(),
          },
        });
        return { mode: 'REPLAY', response, httpStatus: 409 };
      }

      return {
        mode: 'REPLAY',
        response: existingLog.responseBodyRedacted,
        httpStatus: existingLog.httpStatus,
      };
    }

    throw new Error('Idempotency reservation was not resolved');
  }
}
