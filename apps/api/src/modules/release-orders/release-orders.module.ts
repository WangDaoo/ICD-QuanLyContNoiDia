import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { ReleaseOrdersController } from './release-orders.controller';
import { ReleaseOrderService } from './services/release-order.service';

@Module({
  imports: [PrismaModule],
  controllers: [ReleaseOrdersController],
  providers: [ReleaseOrderService],
  exports: [ReleaseOrderService],
})
export class ReleaseOrdersModule {}
