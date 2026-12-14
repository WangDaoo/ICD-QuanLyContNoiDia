import { BadRequestException, ConflictException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../../../database/prisma.service';
import { Prisma } from '../../../../generated/prisma/client';
import { hashPartnerRequest } from '../utils/partner-request-hash.util';
import { PartnerApiIdempotencyService } from './partner-api-idempotency.service';

describe('PartnerApiIdempotencyService', () => {
  let service: PartnerApiIdempotencyService;
  let prisma: {
    partnerApiLog: {
      findFirst: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
    };
  };

  const principal = {
    clientId: 'client-1',
    partnerCode: 'PARTNER-01',
    partnerName: 'Test Partner',
    scopes: ['handover.accept'],
  };

  beforeEach(async () => {
    prisma = {
      partnerApiLog: {
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PartnerApiIdempotencyService,
        {
          provide: PrismaService,
          useValue: prisma,
        },
      ],
    }).compile();

    service = module.get<PartnerApiIdempotencyService>(PartnerApiIdempotencyService);
  });

  describe('assertValidKey', () => {
    it('throws BadRequestException if key is missing', () => {
      expect(() => service.assertValidKey(undefined)).toThrow(BadRequestException);
    });

    it('throws BadRequestException if key format is invalid', () => {
      expect(() => service.assertValidKey('short')).toThrow(BadRequestException);
      expect(() => service.assertValidKey('invalid spaces in key 123')).toThrow(
        BadRequestException,
      );
    });

    it('returns valid key', () => {
      expect(service.assertValidKey('valid-idempotency-key-12345')).toBe(
        'valid-idempotency-key-12345',
      );
    });
  });

  describe('reserveOrReplay', () => {
    const payload = { accepted_at: '2026-09-19T10:00:00Z' };
    const hash = hashPartnerRequest(payload);

    it.each([false, true])(
      'maps a unique reservation race to the winner outcome (conflicting body: %s)',
      async (conflict) => {
        const savedResponse = { handover_id: 'h1', status: 'PARTNER_ACCEPTED' };
        prisma.partnerApiLog.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({
          id: 'winner',
          requestHash: conflict ? 'other-hash' : hash,
          completedAt: new Date(),
          responseBodyRedacted: savedResponse,
          httpStatus: 200,
        });
        prisma.partnerApiLog.create.mockRejectedValue(
          new Prisma.PrismaClientKnownRequestError('Unique reservation', {
            code: 'P2002',
            clientVersion: 'test',
          }),
        );
        const pending = service.reserveOrReplay(
          {
            principal,
            endpoint: '/api/v1/external/handovers/h1/accept',
            method: 'POST',
            idempotencyKey: 'key-12345678',
            body: payload,
            requestId: 'req-1',
          },
          prisma as unknown as Prisma.TransactionClient,
        );
        if (conflict) {
          await expect(pending).rejects.toThrow(ConflictException);
        } else {
          await expect(pending).resolves.toEqual({
            mode: 'REPLAY',
            response: savedResponse,
            httpStatus: 200,
          });
        }
        expect(prisma.partnerApiLog.create).toHaveBeenCalledTimes(1);
      },
    );

    it('propagates reservation persistence failures without claiming an outcome', async () => {
      prisma.partnerApiLog.findFirst.mockResolvedValue(null);
      const failure = new Error('Storage unavailable');
      prisma.partnerApiLog.create.mockRejectedValue(failure);
      await expect(
        service.reserveOrReplay(
          {
            principal,
            endpoint: '/api/v1/external/handovers/h1/accept',
            method: 'POST',
            idempotencyKey: 'key-12345678',
            body: payload,
            requestId: 'req-1',
          },
          prisma as unknown as Prisma.TransactionClient,
        ),
      ).rejects.toBe(failure);
      expect(prisma.partnerApiLog.update).not.toHaveBeenCalled();
    });

    it('creates PENDING log when key is new (EXECUTE mode)', async () => {
      prisma.partnerApiLog.findFirst.mockResolvedValue(null);
      prisma.partnerApiLog.create.mockResolvedValue({ id: 'log-123' });

      const result = await service.reserveOrReplay(
        {
          principal,
          endpoint: '/api/v1/external/handovers/h1/accept',
          method: 'POST',
          idempotencyKey: 'key-12345678',
          body: payload,
          requestId: 'req-1',
        },
        prisma as unknown as Prisma.TransactionClient,
      );

      expect(result).toEqual({
        mode: 'EXECUTE',
        logId: 'log-123',
        requestHash: hash,
      });
      expect(prisma.partnerApiLog.create).toHaveBeenCalled();
    });

    it('throws ConflictException if payload differs from previous request (IDEMPOTENCY_CONFLICT)', async () => {
      prisma.partnerApiLog.findFirst.mockResolvedValue({
        id: 'log-1',
        requestHash: 'different-hash',
        completedAt: new Date(),
        responseBodyRedacted: { status: 'PARTNER_ACCEPTED' },
      });

      await expect(
        service.reserveOrReplay(
          {
            principal,
            endpoint: '/api/v1/external/handovers/h1/accept',
            method: 'POST',
            idempotencyKey: 'key-12345678',
            body: payload,
            requestId: 'req-1',
          },
          prisma as unknown as Prisma.TransactionClient,
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('closes an orphaned reservation with a durable reconciliation error', async () => {
      prisma.partnerApiLog.findFirst.mockResolvedValue({
        id: 'log-1',
        requestHash: hash,
        completedAt: null,
        responseBodyRedacted: null,
        requestId: 'original-request',
      });

      await expect(
        service.reserveOrReplay(
          {
            principal,
            endpoint: '/api/v1/external/handovers/h1/accept',
            method: 'POST',
            idempotencyKey: 'key-12345678',
            body: payload,
            requestId: 'req-1',
          },
          prisma as unknown as Prisma.TransactionClient,
        ),
      ).resolves.toMatchObject({
        mode: 'REPLAY',
        httpStatus: 409,
        response: { request_id: 'original-request', error_code: 'IDEMPOTENCY_OUTCOME_UNKNOWN' },
      });
      expect(prisma.partnerApiLog.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ completedAt: expect.any(Date), httpStatus: 409 }),
        }),
      );
    });

    it('replays response when already completed (REPLAY mode)', async () => {
      const savedResponse = {
        handover_id: 'h1',
        status: 'PARTNER_ACCEPTED',
      };

      prisma.partnerApiLog.findFirst.mockResolvedValue({
        id: 'log-1',
        requestHash: hash,
        completedAt: new Date(),
        responseBodyRedacted: savedResponse,
        httpStatus: 200,
      });

      const result = await service.reserveOrReplay(
        {
          principal,
          endpoint: '/api/v1/external/handovers/h1/accept',
          method: 'POST',
          idempotencyKey: 'key-12345678',
          body: payload,
          requestId: 'req-1',
        },
        prisma as unknown as Prisma.TransactionClient,
      );

      expect(result).toEqual({
        mode: 'REPLAY',
        response: savedResponse,
        httpStatus: 200,
      });
    });
  });
});
