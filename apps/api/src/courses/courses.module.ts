import { Module } from '@nestjs/common';
import { CoursesController } from './courses.controller.js';
import { CoursesService } from './courses.service.js';

/** Онлайн-курсы: модули, уроки, прогресс учеников. */
@Module({
  controllers: [CoursesController],
  providers: [CoursesService],
})
export class CoursesModule {}
