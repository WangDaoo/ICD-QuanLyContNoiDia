import { Module } from '@nestjs/common';

import { PrismaModule } from '../../database/prisma.module';
import { ContainerDamagesController } from './container-damages.controller';
import { ContainerDamagesService } from './services/container-damages.service';

@Module({
  imports: [PrismaModule],
  controllers: [ContainerDamagesController],
  providers: [ContainerDamagesService],
  exports: [ContainerDamagesService],
})
export class ContainerDamagesModule {}
