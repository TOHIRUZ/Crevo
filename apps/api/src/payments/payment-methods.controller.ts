import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  type AddCardInput,
  type VerifyCardInput,
  addCardSchema,
  verifyCardSchema,
} from '@crevo/shared';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentViewer } from '../auth/viewer.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Viewer } from '../domain/access.js';
import { PaymentGateways } from './payment-gateways.service.js';
import { PaymentMethodsService } from './payment-methods.service.js';

@Controller()
export class PaymentMethodsController {
  constructor(
    @Inject(PaymentMethodsService)
    private readonly methods: PaymentMethodsService,
    @Inject(PaymentGateways) private readonly gateways: PaymentGateways,
  ) {}

  /** Какие способы оплаты доступны (для сайта). */
  @Get('payments/providers')
  providers() {
    return this.gateways.available();
  }

  @Get('me/payment-methods')
  @UseGuards(AuthGuard)
  list(@CurrentViewer() viewer: Viewer) {
    return this.methods.list(viewer.userId);
  }

  @Post('me/payment-methods')
  @UseGuards(AuthGuard)
  add(
    @CurrentViewer() viewer: Viewer,
    @Body(new ZodPipe(addCardSchema)) body: AddCardInput,
  ) {
    return this.methods.add(viewer.userId, body);
  }

  @Post('me/payment-methods/:id/resend')
  @UseGuards(AuthGuard)
  resend(@CurrentViewer() viewer: Viewer, @Param('id') id: string) {
    return this.methods.resend(viewer.userId, id);
  }

  @Post('me/payment-methods/:id/verify')
  @UseGuards(AuthGuard)
  verify(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body(new ZodPipe(verifyCardSchema)) body: VerifyCardInput,
  ) {
    return this.methods.verify(viewer.userId, id, body.code);
  }

  @Delete('me/payment-methods/:id')
  @UseGuards(AuthGuard)
  remove(@CurrentViewer() viewer: Viewer, @Param('id') id: string) {
    return this.methods.remove(viewer.userId, id);
  }
}
