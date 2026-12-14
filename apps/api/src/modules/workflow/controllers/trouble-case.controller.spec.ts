// src/modules/workflow/controllers/trouble-case.controller.spec.ts
import { Reflector } from '@nestjs/core';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { REQUIRED_PERMISSIONS_KEY } from '../../../common/constants/auth-metadata.constants';
import { PERMISSION_CODES } from '../../../common/constants/permission-codes.constants';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';
import { OverrideTroubleCaseDto } from '../dto/override-trouble-case.dto';
import { TroubleCaseController } from './trouble-case.controller';

const actor = { id: 'user-2', icdId: 'icd-1' } as AuthenticatedUser;

describe('TroubleCaseController', () => {
  it('requires trouble_gate.override to override and container.update to recheck', () => {
    const reflector = new Reflector();
    expect(reflector.get(REQUIRED_PERMISSIONS_KEY, TroubleCaseController.prototype.override)).toEqual([
      PERMISSION_CODES.TROUBLE_GATE_OVERRIDE,
    ]);
    expect(reflector.get(REQUIRED_PERMISSIONS_KEY, TroubleCaseController.prototype.recheck)).toEqual([
      PERMISSION_CODES.CONTAINER_UPDATE,
    ]);
  });

  it('delegates to the service and wraps the result in data', async () => {
    const service = {
      override: jest.fn().mockResolvedValue({ id: 'case-1' }),
      recheck: jest.fn().mockResolvedValue({ id: 'case-1' }),
    };
    const controller = new TroubleCaseController(service as never);

    await expect(
      controller.override('case-1', { reason: 'Khách hàng xác nhận qua điện thoại' }, actor),
    ).resolves.toEqual({ data: { id: 'case-1' } });
    expect(service.override).toHaveBeenCalledWith('case-1', 'Khách hàng xác nhận qua điện thoại', actor);

    await expect(controller.recheck('case-1', actor)).resolves.toEqual({ data: { id: 'case-1' } });
    expect(service.recheck).toHaveBeenCalledWith('case-1', actor);
  });

  it('trims the override reason and requires at least 10 characters', async () => {
    const short = plainToInstance(OverrideTroubleCaseDto, { reason: '   ngắn   ' });
    expect(short.reason).toBe('ngắn');
    expect(await validate(short)).toHaveLength(1);

    const valid = plainToInstance(OverrideTroubleCaseDto, { reason: '  Khách hàng xác nhận qua điện thoại  ' });
    expect(valid.reason).toBe('Khách hàng xác nhận qua điện thoại');
    expect(await validate(valid)).toHaveLength(0);
  });
});
