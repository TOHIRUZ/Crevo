import { Module } from '@nestjs/common';
import { PollsController } from './polls.controller.js';
import { PollsService } from './polls.service.js';

/** Опросы автора в постах и курсах. */
@Module({
  controllers: [PollsController],
  providers: [PollsService],
})
export class PollsModule {}
