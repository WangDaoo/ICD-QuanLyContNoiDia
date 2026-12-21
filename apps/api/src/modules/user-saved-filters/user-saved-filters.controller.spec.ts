import { ForbiddenException } from '@nestjs/common';
import { rolePermissions } from '../../../prisma/seed/data/role-permissions.data';
import type { RoleCode } from '../../common/constants/role-codes.constants';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.types';
import type { UserSavedFiltersService } from './services/user-saved-filters.service';
import { UserSavedFiltersController } from './user-saved-filters.controller';

function actorWithRole(role: RoleCode): AuthenticatedUser {
  return {
    id: 'user-1',
    icdId: 'site-1',
    sessionId: 'sess-1',
    name: 'Test User',
    email: 'test@example.com',
    roleCodes: [role],
    permissionCodes: [...rolePermissions[role]],
    consigneeId: null,
  };
}

function buildController() {
  const service = {
    findMany: jest.fn().mockResolvedValue([]),
    create: jest.fn().mockResolvedValue({ id: 'filter-1' }),
  };
  const controller = new UserSavedFiltersController(service as unknown as UserSavedFiltersService);
  return { controller, service };
}

const dto = { view: 'work-queue' as const, name: 'Việc bãi', filterJson: { type: 'YARD_OPERATIONS' } };

describe('UserSavedFiltersController work-queue filters', () => {
  it.each(['YARD_STAFF', 'GATE_STAFF', 'OPERATOR', 'MANAGER'] as const)(
    'lets %s, who can see the work queue, save and read work-queue filters',
    async (role) => {
      const { controller, service } = buildController();
      const actor = actorWithRole(role);

      await expect(controller.create(dto, actor)).resolves.toEqual({ data: { id: 'filter-1' } });
      await expect(controller.findMany('work-queue', actor)).resolves.toEqual({ data: [] });
      expect(service.create).toHaveBeenCalledWith(dto, actor);
    },
  );

  it.each(['CONSIGNEE', 'AGENT'] as const)(
    'rejects %s, who cannot open the work queue',
    async (role) => {
      const { controller, service } = buildController();

      await expect(controller.create(dto, actorWithRole(role))).rejects.toBeInstanceOf(ForbiddenException);
      expect(service.create).not.toHaveBeenCalled();
    },
  );
});
