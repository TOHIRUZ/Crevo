import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { MediaModule } from '../media/media.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { PayoutsModule } from '../payouts/payouts.module.js';
import { AccountController } from './account.controller.js';
import { AccountService } from './account.service.js';
import { HomeworkFilesService } from '../courses/homework-files.service.js';

@Module({
  imports: [AuthModule, MediaModule, PaymentsModule, PayoutsModule],
  controllers: [AccountController],
  providers: [AccountService, HomeworkFilesService],
})
export class AccountModule {}
