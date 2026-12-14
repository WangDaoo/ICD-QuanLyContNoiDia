import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { ReleaseOrdersModule } from '../release-orders/release-orders.module';
import { PortalController } from './portal.controller';
import { PortalService } from './portal.service';

@Module({
  imports: [PrismaModule, ReleaseOrdersModule],
  controllers: [PortalController],
  providers: [PortalService],
})
export class PortalModule {}
