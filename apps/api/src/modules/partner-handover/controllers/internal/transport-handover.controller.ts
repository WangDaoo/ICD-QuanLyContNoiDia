import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { PERMISSION_CODES } from '../../../../common/constants/permission-codes.constants';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { Permissions } from '../../../../common/decorators/permissions.decorator';
import type { AuthenticatedUser } from '../../../../common/types/authenticated-user.types';
import { CreateTransportHandoverDto } from '../../dto/create-transport-handover.dto';
import { DisputeHandoverDto } from '../../dto/handover/dispute-handover.dto';
import { RecoverHandoverDto } from '../../dto/handover/recover-handover.dto';
import { IcdConfirmHandoverDto } from '../../dto/handover/icd-confirm-handover.dto';
import { QueryTransportHandoverDto } from '../../dto/query-transport-handover.dto';
import { HandoverService } from '../../services/handover.service';
import { PartnerClientService } from '../../services/partner-client.service';
import { TransportHandoverReadService } from '../../services/transport-handover-read.service';

@Controller('handovers')
export class TransportHandoverController {
  constructor(
    private readonly handoverService: HandoverService,
    private readonly readService: TransportHandoverReadService,
    private readonly partnerClientService: PartnerClientService,
  ) {}

  @Permissions(PERMISSION_CODES.HANDOVER_CREATE)
  @Post()
  async create(
    @Body() dto: CreateTransportHandoverDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    const data = await this.handoverService.create(
      dto,
      actor.id,
      actor.icdId,
    );
    return {
      data,
      message: 'Tạo biên bản bàn giao vận tải thành công (DRAFT).',
    };
  }

  @Permissions(PERMISSION_CODES.HANDOVER_READ)
  @Get()
  async findMany(
    @Query() query: QueryTransportHandoverDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.readService.findMany(actor.icdId, query);
  }

  /** Danh sách đối tác đang hoạt động – dùng cho dropdown tạo biên bản bàn giao. */
  @Permissions(PERMISSION_CODES.HANDOVER_CREATE)
  @Get('partner-clients')
  async getPartnerClientOptions() {
    const data = await this.partnerClientService.listActiveOptions();
    return { data };
  }

  @Permissions(PERMISSION_CODES.HANDOVER_READ)
  @Get(':id')
  async findById(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    const data = await this.readService.findById(id, actor.icdId);
    return { data };
  }

  @Permissions(PERMISSION_CODES.HANDOVER_CREATE)
  @Post(':id/publish')
  async publish(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    const data = await this.handoverService.publish(
      id,
      actor.id,
      actor.icdId,
    );
    return {
      data,
      message: 'Công bố biên bản bàn giao thành công (READY_FOR_HANDOVER).',
    };
  }

  @Permissions(PERMISSION_CODES.HANDOVER_CONFIRM)
  @Post(':id/icd-confirm')
  async icdConfirm(
    @Param('id') id: string,
    @Body() dto: IcdConfirmHandoverDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    const data = await this.handoverService.icdConfirm(id, dto, actor);
    return {
      data,
      message: 'Xác nhận hoàn tất bàn giao phía ICD thành công (COMPLETED).',
    };
  }

  @Permissions(PERMISSION_CODES.HANDOVER_DISPUTE)
  @Post(':id/recover')
  async recover(
    @Param('id') id: string,
    @Body() dto: RecoverHandoverDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    const data = await this.handoverService.recover(id, dto, actor);
    return { data, message: dto.action === 'RETRY' ? 'Đã cho phép giao lại.' : 'Đã hủy bàn giao.' };
  }

  @Permissions(PERMISSION_CODES.HANDOVER_DISPUTE)
  @Post(':id/dispute')
  async dispute(
    @Param('id') id: string,
    @Body() dto: DisputeHandoverDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    const data = await this.handoverService.dispute(id, dto, actor);
    return {
      data,
      message: 'Ghi nhận tranh chấp biên bản bàn giao thành công (DISPUTED).',
    };
  }
}

@Controller()
export class ContainerHandoverSummaryController {
  constructor(
    private readonly readService: TransportHandoverReadService,
  ) {}

  @Permissions(PERMISSION_CODES.HANDOVER_READ)
  @Get('containers/:visitId/handover-summary')
  async findSummary(
    @Param('visitId') visitId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    const data = await this.readService.findSummaryByContainerVisit(
      visitId,
      actor.icdId,
    );
    return { data };
  }
}
