import { Body, Controller, Delete, ForbiddenException, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { PERMISSION_CODES } from '../../common/constants/permission-codes.constants';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.types';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateUserSavedFilterDto } from './dtos/create-user-saved-filter.dto';
import type { SavedFilterView } from './dtos/create-user-saved-filter.dto';
import { UserSavedFiltersService } from './services/user-saved-filters.service';

/**
 * Maps each saved-filter view to the permission codes that grant access to it
 * (any one is enough). Keeps the permission boundary aligned with the view's
 * data domain so that a user cannot save or read filters for a view they
 * cannot see.
 *
 * There is no dedicated 'work_queue.read' code: the work queue shows a task
 * type to whoever holds one of the permissions that WorkQueueService.getWorkQueue
 * checks for that type, so the same list gates its saved filters.
 */
const VIEW_PERMISSION_MAP: Record<SavedFilterView, readonly string[]> = {
  containers: [PERMISSION_CODES.CONTAINER_READ],
  'work-queue': [
    PERMISSION_CODES.GATE_IN_CREATE,
    PERMISSION_CODES.TRUCK_VISIT_READ,
    PERMISSION_CODES.YARD_UPDATE,
    PERMISSION_CODES.YARD_READ,
    PERMISSION_CODES.YARD_MOVE,
    PERMISSION_CODES.YARD_INSPECT,
    PERMISSION_CODES.YARD_BOOKING,
    PERMISSION_CODES.BILLING_READ,
    PERMISSION_CODES.BILLING_MANAGE,
    PERMISSION_CODES.GATE_PASS_USE,
    PERMISSION_CODES.TROUBLE_GATE_OVERRIDE,
  ],
  'truck-visits': [PERMISSION_CODES.TRUCK_VISIT_READ],
};

function assertViewPermission(view: SavedFilterView, actor: AuthenticatedUser): void {
  const required = VIEW_PERMISSION_MAP[view];
  if (!required) return; // unknown view — service will reject it
  const hasPerm =
    actor.permissionCodes.includes('*') ||
    required.some((code) => actor.permissionCodes.includes(code));
  if (!hasPerm) {
    throw new ForbiddenException({
      code: 'INSUFFICIENT_PERMISSION',
      message: `Bạn không có quyền truy cập bộ lọc cho view '${view}'.`,
    });
  }
}

@Controller()
export class UserSavedFiltersController {
  constructor(private readonly service: UserSavedFiltersService) {}

  /**
   * GET /user-saved-filters?view=containers
   * Returns the calling user's saved filters for a specific view.
   * Authentication only — view-specific permission is enforced by assertViewPermission.
   */
  @UseGuards(JwtAuthGuard)
  @Get('user-saved-filters')
  async findMany(
    @Query('view') view: SavedFilterView,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    assertViewPermission(view, actor);
    const data = await this.service.findMany(view ?? '', actor);
    return { data };
  }

  /**
   * POST /user-saved-filters
   * Creates a saved filter for the calling user.
   * Authentication only — view-specific permission is enforced by assertViewPermission.
   */
  @UseGuards(JwtAuthGuard)
  @Post('user-saved-filters')
  async create(
    @Body() dto: CreateUserSavedFilterDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    assertViewPermission(dto.view, actor);
    const data = await this.service.create(dto, actor);
    return { data };
  }

  /**
   * DELETE /user-saved-filters/:id
   * Deletes a saved filter owned by the calling user.
   * Ownership is enforced in the service layer (ForbiddenException if wrong user).
   */
  @UseGuards(JwtAuthGuard)
  @Delete('user-saved-filters/:id')
  async remove(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    await this.service.remove(id, actor);
    return { data: null };
  }
}
