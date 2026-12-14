import { Module } from '@nestjs/common';

import { PrismaModule } from '../../database/prisma.module';
import { EirController } from './eir.controller';
import { EirService } from './services/eir.service';

@Module({
  imports: [PrismaModule],
  controllers: [EirController],
  providers: [EirService],
  exports: [EirService],
})
export class EirModule {}
