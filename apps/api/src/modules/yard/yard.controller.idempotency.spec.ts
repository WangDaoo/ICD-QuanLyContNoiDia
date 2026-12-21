import 'reflect-metadata';
import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants';
import { RouteParamtypes } from '@nestjs/common/enums/route-paramtypes.enum';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.types';
import type { CreateInYardBookingDto } from './dto/create-in-yard-booking.dto';
import type { RequestContainerInspectionDto } from './dto/request-container-inspection.dto';
import { YardController } from './yard.controller';

const ACTOR = { id: 'user-1', icdId: 'icd-1' } as AuthenticatedUser;
const KEY = 'mobile-retry-key-0001';

function setup() {
  const inspectionService = { requestInspection: jest.fn().mockResolvedValue({ id: 'insp-1' }) };
  const bookingService = { createBooking: jest.fn().mockResolvedValue({ id: 'book-1' }) };
  const controller = new YardController(
    {} as any,
    {} as any,
    {} as any,
    inspectionService as any,
    bookingService as any,
    {} as any,
    {} as any,
  );
  return { controller, inspectionService, bookingService };
}

function headerArgs(method: 'createBooking' | 'requestInspection') {
  const metadata = Reflect.getMetadata(ROUTE_ARGS_METADATA, YardController, method) ?? {};
  return Object.entries(metadata as Record<string, { index: number; data?: unknown }>)
    .filter(([key]) => key.startsWith(`${RouteParamtypes.HEADERS}:`))
    .map(([, value]) => value);
}

describe('YardController idempotency (mobile retries)', () => {
  it.each(['createBooking', 'requestInspection'] as const)(
    '%s reads the Idempotency-Key header',
    (method) => {
      expect(headerArgs(method)).toEqual([
        expect.objectContaining({ data: 'idempotency-key' }),
      ]);
    },
  );

  it('passes the Idempotency-Key to the booking service', async () => {
    const { controller, bookingService } = setup();
    const dto = { bookingType: 'INSPECTION' } as unknown as CreateInYardBookingDto;

    await (controller.createBooking as (...args: unknown[]) => Promise<unknown>)(
      'visit-1',
      dto,
      ACTOR,
      KEY,
    );

    expect(bookingService.createBooking).toHaveBeenCalledWith('visit-1', dto, ACTOR, KEY);
  });

  it('passes the Idempotency-Key to the inspection service', async () => {
    const { controller, inspectionService } = setup();
    const dto = { inspectionType: 'CUSTOMS' } as unknown as RequestContainerInspectionDto;

    await (controller.requestInspection as (...args: unknown[]) => Promise<unknown>)(
      'visit-1',
      dto,
      ACTOR,
      KEY,
    );

    expect(inspectionService.requestInspection).toHaveBeenCalledWith('visit-1', dto, ACTOR, KEY);
  });
});
