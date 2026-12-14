// src/modules/gate-out/dto/confirm-gate-out.dto.spec.ts
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ConfirmGateOutDto } from './confirm-gate-out.dto';

describe('ConfirmGateOutDto EIR GATE_OUT fields', () => {
  const base = { visitId: '7f8c2a7e-4b5d-4c1e-9a3f-2d6b8e1f0a11', qrToken: 'q'.repeat(32) };

  it('accepts the optional EIR fields and trims the seal number', async () => {
    const dto = plainToInstance(ConfirmGateOutDto, {
      ...base,
      conditionCode: 'MINOR_DAMAGE',
      sealStatus: 'INTACT',
      sealNumber: '  SEAL-001  ',
      overallNotes: 'Trầy nhẹ cửa sau',
    });

    expect(await validate(dto)).toHaveLength(0);
    expect(dto.sealNumber).toBe('SEAL-001');
  });

  it('rejects an unknown condition code', async () => {
    const dto = plainToInstance(ConfirmGateOutDto, { ...base, conditionCode: 'BROKEN' });

    const errors = await validate(dto);

    expect(errors.map((error) => error.property)).toEqual(['conditionCode']);
  });
});
