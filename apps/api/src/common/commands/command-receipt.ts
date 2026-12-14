import { BadRequestException, ConflictException } from '@nestjs/common';
import { hashCommandPayload } from '../security/command-hash.util';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../database/prisma.service';
import type { AuthenticatedUser } from '../types/authenticated-user.types';

/** The receipt and every business write share a single InnoDB transaction. */
export function executeRecordedCommand<T>(
  db: PrismaService,
  actor: AuthenticatedUser,
  operation: string,
  key: string | undefined,
  payload: unknown,
  action: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  const options = { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted };
  if (key === undefined) return db.$transaction(action, options);
  if (!/^[A-Za-z0-9._:-]{8,200}$/.test(key))
    throw new BadRequestException('Idempotency-Key không hợp lệ.');
  const scope = hashCommandPayload([actor.icdId, actor.id, key]);
  const hash = hashCommandPayload([operation, payload]);
  return db.$transaction(async (tx) => {
    // On a race the second connection waits on the same primary key until
    // the first commits (or rolls back, allowing a fresh attempt).
    await tx.$executeRaw`INSERT INTO command_receipt (scope_key, request_hash)
      VALUES (${scope}, ${hash}) ON DUPLICATE KEY UPDATE scope_key = scope_key`;
    const [receipt] = await tx.$queryRaw<
      { request_hash: string; response_body: string | null }[]
    >`SELECT request_hash, response_body FROM command_receipt WHERE scope_key = ${scope} FOR UPDATE`;
    if (!receipt) throw new Error('Missing command receipt');
    if (receipt.request_hash !== hash)
      throw new ConflictException({
        code: 'IDEMPOTENCY_CONFLICT',
        message: 'Mã yêu cầu đã được dùng cho nội dung khác.',
      });
    if (receipt.response_body !== null) return JSON.parse(receipt.response_body) as T;
    const result = await action(tx);
    await tx.$executeRaw`UPDATE command_receipt SET response_body = ${JSON.stringify(result)} WHERE scope_key = ${scope}`;
    return result;
  }, options);
}
