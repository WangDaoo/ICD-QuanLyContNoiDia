import { Controller, Get } from '@nestjs/common';
import { PERMISSION_CODES } from '../../../common/constants/permission-codes.constants';
import { Permissions } from '../../../common/decorators/permissions.decorator';
import { PrismaService } from '../../../database/prisma.service';
import { CEDEX_CODE_SET } from '../data/cedex-codes.data';

/**
 * MasterDataController — read-only aggregate and CEDEX endpoint.
 *
 * NOTE: Create and update routes for each entity type were removed (defect 17).
 * Those handlers were dead code because the specialised entity controllers
 * (ShippingLinesController, ConsigneesController, ClearingAgentsController,
 * TransportersController) are registered before this controller and their exact
 * path segments always win over the :type wildcard. Use the entity controllers
 * directly for mutations.
 */
@Controller('admin/master-data')
export class MasterDataController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('cedex-codes')
  @Permissions(PERMISSION_CODES.MASTER_DATA_READ)
  getCedexCodes() {
    return { data: CEDEX_CODE_SET };
  }

  @Get()
  @Permissions(PERMISSION_CODES.MASTER_DATA_READ)
  async findAll() {
    const MASTER_DATA_MAX_ROWS = 1000; // reference lists; exceeding this signals the need for search endpoints
    const [shippingLines, consignees, clearingAgents, transporters] = await Promise.all([
      this.prisma.shippingLine.findMany({ orderBy: { name: 'asc' }, take: MASTER_DATA_MAX_ROWS }),
      this.prisma.consignee.findMany({ orderBy: { name: 'asc' }, take: MASTER_DATA_MAX_ROWS }),
      this.prisma.clearingAgent.findMany({ orderBy: { name: 'asc' }, take: MASTER_DATA_MAX_ROWS }),
      this.prisma.transporter.findMany({ orderBy: { name: 'asc' }, take: MASTER_DATA_MAX_ROWS }),
    ]);

    return {
      shippingLines,
      consignees,
      clearingAgents,
      transporters,
    };
  }
}
