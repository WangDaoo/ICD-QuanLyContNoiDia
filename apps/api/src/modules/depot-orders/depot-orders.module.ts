import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { DepotOrdersController } from './depot-orders.controller';
import { DepotOrderService } from './services/depot-order.service';

@Module({
  imports: [PrismaModule],
  controllers: [DepotOrdersController],
  providers: [DepotOrderService],
  exports: [DepotOrderService],
})
export class DepotOrdersModule {}
