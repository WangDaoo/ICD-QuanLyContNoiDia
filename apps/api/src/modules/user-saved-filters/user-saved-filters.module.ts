import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { UserSavedFiltersController } from './user-saved-filters.controller';
import { UserSavedFiltersService } from './services/user-saved-filters.service';

@Module({
  imports: [PrismaModule],
  controllers: [UserSavedFiltersController],
  providers: [UserSavedFiltersService],
  exports: [UserSavedFiltersService],
})
export class UserSavedFiltersModule {}
