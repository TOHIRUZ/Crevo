import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { CourseTasksController } from './course-tasks.controller.js';
import { CourseTasksService } from './course-tasks.service.js';
import { CoursesController } from './courses.controller.js';
import { CoursesService } from './courses.service.js';
import { HomeworkFilesService } from './homework-files.service.js';

/** Онлайн-курсы: модули, уроки, прогресс учеников, тесты и домашние задания. */
@Module({
  imports: [NotificationsModule],
  controllers: [CoursesController, CourseTasksController],
  providers: [CoursesService, CourseTasksService, HomeworkFilesService],
})
export class CoursesModule {}
