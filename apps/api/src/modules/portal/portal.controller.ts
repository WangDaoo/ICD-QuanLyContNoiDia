import { Controller, Get, Post, Body, Query, BadRequestException } from '@nestjs/common';
import { PERMISSION_CODES } from '../../common/constants/permission-codes.constants';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { CustomerScoped } from '../../common/decorators/customer-scoped.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.types';
import { PortalService } from './portal.service';
import { CreateReleaseOrderDto } from '../release-orders/dtos/create-release-order.dto';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { IsOptional, IsString, IsUUID } from 'class-validator';

class PortalQueryDto extends PaginationQueryDto {
  /**
   * Required: the consignee whose data to retrieve.
   * Portal-role users can only access their own consigneeId (enforced at the service layer).
   */
  @IsOptional()
  @IsString()
  @IsUUID()
  consigneeId?: string;
}

@Controller('portal')
export class PortalController {
  constructor(private readonly portalService: PortalService) {}

  /**
   * GET /portal/containers — Danh sách container của consignee.
   */
  @CustomerScoped()
  @Permissions(PERMISSION_CODES.PORTAL_READ)
  @Get('containers')
  async getContainers(@Query() query: PortalQueryDto, @CurrentUser() actor: AuthenticatedUser) {
    if (!query.consigneeId) {
      throw new BadRequestException({
        code: 'PORTAL_CONSIGNEE_REQUIRED',
        message: 'Vui lòng cung cấp mã chủ hàng (consigneeId).',
      });
    }
    return this.portalService.getContainers(query, query.consigneeId, actor);
  }

  /**
   * GET /portal/invoices — Danh sách hóa đơn của consignee.
   */
  @CustomerScoped()
  @Permissions(PERMISSION_CODES.PORTAL_READ)
  @Get('invoices')
  async getInvoices(@Query() query: PortalQueryDto, @CurrentUser() actor: AuthenticatedUser) {
    if (!query.consigneeId) {
      throw new BadRequestException({
        code: 'PORTAL_CONSIGNEE_REQUIRED',
        message: 'Vui lòng cung cấp mã chủ hàng (consigneeId).',
      });
    }
    return this.portalService.getInvoices(query, query.consigneeId, actor);
  }

  /**
   * GET /portal/release-orders — Danh sách lệnh xuất hàng của consignee.
   */
  @CustomerScoped()
  @Permissions(PERMISSION_CODES.PORTAL_READ)
  @Get('release-orders')
  async getReleaseOrders(
    @Query() query: PortalQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    if (!query.consigneeId) {
      throw new BadRequestException({
        code: 'PORTAL_CONSIGNEE_REQUIRED',
        message: 'Vui lòng cung cấp mã chủ hàng (consigneeId).',
      });
    }
    return this.portalService.getReleaseOrders(query, query.consigneeId, actor);
  }

  /**
   * POST /portal/release-orders — Consignee tự tạo lệnh xuất hàng.
   */
  @CustomerScoped()
  @Permissions(PERMISSION_CODES.RELEASE_ORDER_CREATE)
  @Post('release-orders')
  async createReleaseOrder(
    @Body() dto: CreateReleaseOrderDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    const data = await this.portalService.createReleaseOrder(dto, actor);
    return { data };
  }
}
