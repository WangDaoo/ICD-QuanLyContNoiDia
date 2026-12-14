// apps/web/src/components/gate-scheduling/appointment-form.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  EMPTY_APPOINTMENT_FORM,
  OUT_NEEDS_CONTAINER_OR_RELEASE,
  buildAppointmentPayload,
  releaseOrderOptionLabel,
} from './appointment-form';

const slot = { slotStart: '2026-12-12T08:00', slotEnd: '2026-12-12T10:00' };

test('an inbound appointment sends Vietnam-time instants and upper-cased plate/container, no release order', () => {
  assert.deepEqual(
    buildAppointmentPayload({
      ...EMPTY_APPOINTMENT_FORM,
      ...slot,
      plateNumber: ' 51c-12345 ',
      containerNumber: 'mscu1234567',
      releaseOrderId: 'ro-1',
      notes: '  Giao trước 9h ',
    }),
    {
      ok: true,
      payload: {
        direction: 'IN',
        slotStart: '2026-12-12T01:00:00.000Z',
        slotEnd: '2026-12-12T03:00:00.000Z',
        plateNumber: '51C-12345',
        containerNumber: 'MSCU1234567',
        notes: 'Giao trước 9h',
      },
    },
  );
});

test('empty optional fields are left out of the payload', () => {
  assert.deepEqual(buildAppointmentPayload({ ...EMPTY_APPOINTMENT_FORM, ...slot }), {
    ok: true,
    payload: { direction: 'IN', slotStart: '2026-12-12T01:00:00.000Z', slotEnd: '2026-12-12T03:00:00.000Z' },
  });
});

test('an outbound appointment needs a container number or a release order', () => {
  const out = { ...EMPTY_APPOINTMENT_FORM, ...slot, direction: 'OUT' as const };
  assert.deepEqual(buildAppointmentPayload(out), { ok: false, message: OUT_NEEDS_CONTAINER_OR_RELEASE });
  assert.deepEqual(buildAppointmentPayload({ ...out, containerNumber: '   ' }), {
    ok: false,
    message: OUT_NEEDS_CONTAINER_OR_RELEASE,
  });
  const withOrder = buildAppointmentPayload({ ...out, releaseOrderId: 'ro-1' });
  assert.ok(withOrder.ok && withOrder.payload.releaseOrderId === 'ro-1' && withOrder.payload.direction === 'OUT');
  const withContainer = buildAppointmentPayload({ ...out, containerNumber: 'tghu7654321' });
  assert.ok(withContainer.ok && withContainer.payload.containerNumber === 'TGHU7654321');
});

test('the slot must end after it starts and both times must be real', () => {
  assert.deepEqual(
    buildAppointmentPayload({ ...EMPTY_APPOINTMENT_FORM, slotStart: '2026-12-12T10:00', slotEnd: '2026-12-12T08:00' }),
    { ok: false, message: 'Giờ kết thúc phải sau giờ bắt đầu.' },
  );
  assert.deepEqual(
    buildAppointmentPayload({ ...EMPTY_APPOINTMENT_FORM, slotStart: '2026-12-12T08:00', slotEnd: '2026-12-12T08:00' }),
    { ok: false, message: 'Giờ kết thúc phải sau giờ bắt đầu.' },
  );
  assert.deepEqual(buildAppointmentPayload({ ...EMPTY_APPOINTMENT_FORM, slotEnd: '2026-12-12T08:00' }), {
    ok: false,
    message: 'Thời gian không hợp lệ.',
  });
  assert.deepEqual(
    buildAppointmentPayload({ ...EMPTY_APPOINTMENT_FORM, slotStart: '2026-02-30T08:00', slotEnd: '2026-03-01T08:00' }),
    { ok: false, message: 'Thời gian không hợp lệ.' },
  );
});

test('buildAppointmentPayload upper-cases plate and container regardless of onChange', () => {
  const result = buildAppointmentPayload({
    ...EMPTY_APPOINTMENT_FORM,
    ...slot,
    plateNumber: 'abc-123',
    containerNumber: 'tghu7654321',
  });
  assert.ok(result.ok);
  assert.equal(result.payload.plateNumber, 'ABC-123');
  assert.equal(result.payload.containerNumber, 'TGHU7654321');
});

test('release order options show reference, consignee and containers like the old form', () => {
  assert.equal(
    releaseOrderOptionLabel({
      id: 'ro-1',
      referenceNumber: 'RO-0001',
      consigneeName: 'Công ty A',
      items: [{ containerNumber: 'MSCU1234567' }, { containerNumber: undefined }, { containerNumber: 'TGHU7654321' }],
    }),
    'RO-0001 · Công ty A · MSCU1234567, TGHU7654321',
  );
  assert.equal(releaseOrderOptionLabel({ id: 'a1b2c3d4-0000', items: [] }), 'a1b2c3d4');
});
