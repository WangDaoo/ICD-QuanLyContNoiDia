import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../database/prisma.service';
import type { Prisma } from '../../../../generated/prisma/client';
import type { PartnerApiPrincipal } from '../types/partner-api.types';
import {
  NormalizedPartnerError,
  normalizeExternalPartnerError,
  PartnerCommandOutcomeException,
} from '../utils/partner-api-error.util';
import { redactPartnerApiPayload } from '../utils/partner-api-redaction.util';
import { PartnerApiIdempotencyService } from './partner-api-idempotency.service';

export interface ExecutePartnerCommandInput<T> {
  principal: PartnerApiPrincipal;
  endpoint: string;
  method: string;
  idempotencyKey: string | undefined;
  body: unknown;
  requestId: string;
  command: (tx: Prisma.TransactionClient) => Promise<T>;
}

// Escapes the interactive transaction so every partial business write and the
// reservation are rolled back before a durable error outcome is stored.
class RolledBackPartnerCommand extends Error {
  constructor(readonly outcome: NormalizedPartnerError) {
    super('Partner command rolled back');
  }
}

@Injectable()
export class PartnerApiCommandExecutorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly idempotency: PartnerApiIdempotencyService,
  ) {}

  async execute<T extends { handover_id?: string; status?: string }>(
    input: ExecutePartnerCommandInput<T>,
  ): Promise<T> {
    const idempotencyKey = this.idempotency.assertValidKey(input.idempotencyKey);
    const startTime = Date.now();

    const attempt = (failure?: NormalizedPartnerError) =>
      this.prisma.$transaction(
        async (tx) => {
          // A per-client lock serializes reservation races without a new table.
          // This caps one partner's command concurrency; unrelated clients stay parallel.
          await tx.$queryRawUnsafe(
            'SELECT id FROM partner_api_client WHERE id = ? FOR UPDATE',
            input.principal.clientId,
          );
          const reservation = await this.idempotency.reserveOrReplay(
            { ...input, idempotencyKey },
            tx,
          );
          if (reservation.mode === 'REPLAY') {
            return { status: reservation.httpStatus, body: reservation.response };
          }

          let result: T | undefined;
          if (!failure) {
            try {
              result = await input.command(tx);
            } catch (error) {
              throw new RolledBackPartnerCommand(
                normalizeExternalPartnerError(error, input.requestId),
              );
            }
          }

          // Canonical JSON is both the returned body and the stored replay body.
          const body = JSON.parse(
            JSON.stringify(redactPartnerApiPayload(failure?.body ?? result)),
          ) as Prisma.InputJsonObject;
          const status = failure?.status ?? 200;
          await tx.partnerApiLog.update({
            where: { id: reservation.logId },
            data: {
              httpStatus: status,
              businessStatus: failure ? 'FAILED' : (result?.status ?? 'SUCCESS'),
              errorCode: failure?.body.error_code ?? null,
              responseBodyRedacted: body,
              transportHandoverId: result?.handover_id ?? null,
              latencyMs: Date.now() - startTime,
              completedAt: new Date(),
            },
          });
          await tx.partnerApiClient.update({
            where: { id: input.principal.clientId },
            data: { lastRequestAt: new Date() },
          });
          return { status, body };
        },
        { isolationLevel: 'ReadCommitted' },
      );

    let outcome;
    try {
      outcome = await attempt();
    } catch (error) {
      if (!(error instanceof RolledBackPartnerCommand)) throw error;
      // MySQL's prepared-statement protocol cannot execute SAVEPOINT. A failed
      // command therefore fully rolls back before this second short transaction.
      // Re-lock/replay first: a concurrent retry may already have committed the
      // canonical outcome. A crash between transactions leaves no action or
      // reservation behind, so retry remains safe. Persistence errors escape
      // without caching them as if the business action had succeeded.
      outcome = await attempt(error.outcome);
    }

    // Throw only after committing the failure outcome, so the exception filter
    // returns the original status/body (including request_id) on every replay.
    if (outcome.status >= 400) {
      throw new PartnerCommandOutcomeException({
        status: outcome.status,
        body: outcome.body as NormalizedPartnerError['body'],
      });
    }
    return outcome.body as T;
  }
}
