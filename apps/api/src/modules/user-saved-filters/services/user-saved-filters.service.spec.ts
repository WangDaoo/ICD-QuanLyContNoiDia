import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { UserSavedFiltersService } from './user-saved-filters.service';
import type { PrismaService } from '../../../database/prisma.service';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.types';

const actor: AuthenticatedUser = {
  id: 'user-1',
  icdId: 'site-1',
  sessionId: 'sess-1',
  name: 'Test User',
  email: 'test@example.com',
  roleCodes: ['OPERATOR'],
  permissionCodes: ['container.read'],
  consigneeId: null,
};

function makeFilter(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: 'filter-1',
    userId: 'user-1',
    view: 'containers',
    name: 'My Filter',
    filterJson: { state: 'IN_YARD' },
    createdAt: new Date(),
    ...overrides,
  };
}

function buildService(dbMock: Partial<{ userSavedFilter: Partial<Record<string, jest.Mock>> }>) {
  return new UserSavedFiltersService(dbMock as unknown as PrismaService);
}

describe('UserSavedFiltersService.findMany', () => {
  it('returns filters for the current user and view', async () => {
    const filters = [makeFilter()];
    const db = {
      userSavedFilter: {
        findMany: jest.fn(async () => filters),
      },
    };
    const service = buildService(db);
    const result = await service.findMany('containers', actor);
    expect(result).toBe(filters);
    expect(db.userSavedFilter.findMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', view: 'containers' },
      orderBy: { createdAt: 'asc' },
    });
  });
});

describe('UserSavedFiltersService.create', () => {
  it('creates a saved filter for the current user', async () => {
    const created = makeFilter();
    const db = {
      userSavedFilter: {
        create: jest.fn(async () => created),
      },
    };
    const service = buildService(db);
    const dto = { view: 'containers' as const, name: 'My Filter', filterJson: { state: 'IN_YARD' } };
    const result = await service.create(dto, actor);
    expect(result).toBe(created);
    expect(db.userSavedFilter.create).toHaveBeenCalledWith({
      data: {
        userId: 'user-1',
        view: 'containers',
        name: 'My Filter',
        filterJson: { state: 'IN_YARD' },
      },
    });
  });
});

describe('UserSavedFiltersService.remove', () => {
  it('throws NotFoundException when filter not found', async () => {
    const db = {
      userSavedFilter: {
        findUnique: jest.fn(async () => null),
        delete: jest.fn(),
      },
    };
    const service = buildService(db);
    await expect(service.remove('filter-999', actor)).rejects.toThrow(NotFoundException);
    expect(db.userSavedFilter.delete).not.toHaveBeenCalled();
  });

  it('throws ForbiddenException when filter belongs to another user', async () => {
    const filter = makeFilter({ userId: 'other-user' });
    const db = {
      userSavedFilter: {
        findUnique: jest.fn(async () => filter),
        delete: jest.fn(),
      },
    };
    const service = buildService(db);
    await expect(service.remove('filter-1', actor)).rejects.toThrow(ForbiddenException);
    expect(db.userSavedFilter.delete).not.toHaveBeenCalled();
  });

  it('deletes the filter when the owner calls remove', async () => {
    const filter = makeFilter();
    const db = {
      userSavedFilter: {
        findUnique: jest.fn(async () => filter),
        delete: jest.fn(async () => filter),
      },
    };
    const service = buildService(db);
    await service.remove('filter-1', actor);
    expect(db.userSavedFilter.delete).toHaveBeenCalledWith({ where: { id: 'filter-1' } });
  });
});
