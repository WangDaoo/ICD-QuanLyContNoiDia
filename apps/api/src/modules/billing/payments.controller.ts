import { Headers, Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import { PERMISSION_CODES } from '../../common/constants/permission-codes.constants';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.types';
import { RecordInvoicePaymentDto } from './dto/payment/record-invoice-payment.dto';
import { QueryPaymentsDto } from './dto/payment/query-payments.dto';
import { PaymentService } from './services/payment.service';
import { InvoiceVoidService } from './services/invoice-void.service';
import { ProformaService } from './services/proforma.service';
import { IsString, MinLength } from 'class-validator';

class VoidInvoiceDto {
  @IsString()
  @MinLength(3)
  reason!: string;
}

@Controller()
export class PaymentsController {
  constructor(
    private readonly paymentService: PaymentService,
    private readonly invoiceVoidService: InvoiceVoidService,
    private readonly proformaService: ProformaService,
  ) {}

  @Permissions(PERMISSION_CODES.BILLING_MANAGE)
  @Post('invoices/:invoiceId/payments')
  async create(
    @Param('invoiceId') invoiceId: string,
    @Body() dto: RecordInvoicePaymentDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Headers('idempotency-key') key?: string,
  ) {
    const data = await this.paymentService.createForInvoice(
      invoiceId,
      dto,
      actor, key,
    );
    return { data };
  }

  @Permissions(PERMISSION_CODES.BILLING_READ)
  @Get('payments')
  async findMany(@Query() query: QueryPaymentsDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.paymentService.findMany(query, actor);
  }

  @Permissions(PERMISSION_CODES.BILLING_READ)
  @Get('payments/:id')
  async findById(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    const data = await this.paymentService.findById(id, actor);
    return { data };
  }

  /**
   * POST /invoices/:id/void — Hủy hóa đơn chưa thanh toán đầy đủ.
   */
  @Permissions(PERMISSION_CODES.BILLING_MANAGE)
  @Put('invoices/:id/void')
  async voidInvoice(
    @Param('id') id: string,
    @Body() dto: VoidInvoiceDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    const data = await this.invoiceVoidService.voidInvoice(id, dto.reason, actor);
    return { data };
  }

  /**
   * GET /billing/proforma?containerVisitId=<id> — Tính phí dự kiến không lưu.
   */
  @Permissions(PERMISSION_CODES.BILLING_READ)
  @Get('billing/proforma')
  async getProforma(
    @Query('containerVisitId') containerVisitId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    const data = await this.proformaService.getProforma(containerVisitId, actor);
    return { data };
  }

  /**
   * GET /invoices/:id/proforma — Tính lại phí dự kiến theo container visit của hóa đơn.
   */
  @Permissions(PERMISSION_CODES.BILLING_READ)
  @Get('invoices/:id/proforma')
  async getInvoiceProforma(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    const data = await this.proformaService.getProformaForInvoice(id, actor);
    return { data };
  }
}
