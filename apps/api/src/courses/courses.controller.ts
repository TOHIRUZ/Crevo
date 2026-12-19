import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  type CourseModuleInput,
  type CourseOutlineInput,
  type CreateCourseInput,
  type CreateLessonInput,
  type LessonProgressInput,
  type UpdateCourseInput,
  type UpdateLessonInput,
  courseModuleInputSchema,
  courseOutlineSchema,
  createCourseSchema,
  createLessonSchema,
  lessonProgressSchema,
  updateCourseSchema,
  updateLessonSchema,
} from '@crevo/shared';
import { AuthGuard, OptionalAuthGuard } from '../auth/auth.guard.js';
import { CurrentViewer } from '../auth/viewer.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Viewer } from '../domain/access.js';
import { CoursesService } from './courses.service.js';

/**
 * Онлайн-курсы. Чтение (каталог, курс, урок) открыто и гостям: закрытые уроки приходят без содержимого.
 * Покупка курса: POST /courses/:id/purchase (только сайт), см. OneOffController.
 */
@Controller()
export class CoursesController {
  constructor(
    @Inject(CoursesService) private readonly courses: CoursesService,
  ) {}

  // ---------- Зритель ----------

  @Get('courses')
  @UseGuards(OptionalAuthGuard)
  catalog(
    @CurrentViewer() viewer: Viewer | null,
    @Query('q') q?: string,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    return this.courses.catalog(viewer, { q, cursor, limit });
  }

  @Get('creators/:handle/courses')
  @UseGuards(OptionalAuthGuard)
  byCreator(
    @CurrentViewer() viewer: Viewer | null,
    @Param('handle') handle: string,
  ) {
    return this.courses.listByCreator(viewer, handle);
  }

  @Get('me/courses')
  @UseGuards(AuthGuard)
  mine(@CurrentViewer() viewer: Viewer) {
    return this.courses.mine(viewer);
  }

  @Get('studio/courses')
  @UseGuards(AuthGuard)
  studio(@CurrentViewer() viewer: Viewer) {
    return this.courses.studioList(viewer);
  }

  @Get('courses/:id')
  @UseGuards(OptionalAuthGuard)
  getOne(@CurrentViewer() viewer: Viewer | null, @Param('id') id: string) {
    return this.courses.getOne(viewer, id);
  }

  @Get('lessons/:id')
  @UseGuards(OptionalAuthGuard)
  lesson(@CurrentViewer() viewer: Viewer | null, @Param('id') id: string) {
    return this.courses.lesson(viewer, id);
  }

  @Put('lessons/:id/progress')
  @UseGuards(AuthGuard)
  progress(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body(new ZodPipe(lessonProgressSchema)) body: LessonProgressInput,
  ) {
    return this.courses.saveProgress(viewer, id, body);
  }

  // ---------- Автор ----------

  @Post('courses')
  @UseGuards(AuthGuard)
  create(
    @CurrentViewer() viewer: Viewer,
    @Body(new ZodPipe(createCourseSchema)) body: CreateCourseInput,
  ) {
    return this.courses.create(viewer, body);
  }

  @Patch('courses/:id')
  @UseGuards(AuthGuard)
  update(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body(new ZodPipe(updateCourseSchema)) body: UpdateCourseInput,
  ) {
    return this.courses.update(viewer, id, body);
  }

  @Delete('courses/:id')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  async remove(@CurrentViewer() viewer: Viewer, @Param('id') id: string) {
    await this.courses.remove(viewer, id);
  }

  @Put('courses/:id/outline')
  @UseGuards(AuthGuard)
  reorder(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body(new ZodPipe(courseOutlineSchema)) body: CourseOutlineInput,
  ) {
    return this.courses.reorder(viewer, id, body);
  }

  @Post('courses/:id/modules')
  @UseGuards(AuthGuard)
  addModule(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body(new ZodPipe(courseModuleInputSchema)) body: CourseModuleInput,
  ) {
    return this.courses.addModule(viewer, id, body.title);
  }

  @Patch('course-modules/:id')
  @UseGuards(AuthGuard)
  renameModule(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body(new ZodPipe(courseModuleInputSchema)) body: CourseModuleInput,
  ) {
    return this.courses.renameModule(viewer, id, body.title);
  }

  @Delete('course-modules/:id')
  @UseGuards(AuthGuard)
  removeModule(@CurrentViewer() viewer: Viewer, @Param('id') id: string) {
    return this.courses.removeModule(viewer, id);
  }

  @Post('course-modules/:id/lessons')
  @UseGuards(AuthGuard)
  addLesson(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body(new ZodPipe(createLessonSchema)) body: CreateLessonInput,
  ) {
    return this.courses.addLesson(viewer, id, body);
  }

  @Patch('lessons/:id')
  @UseGuards(AuthGuard)
  updateLesson(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body(new ZodPipe(updateLessonSchema)) body: UpdateLessonInput,
  ) {
    return this.courses.updateLesson(viewer, id, body);
  }

  @Delete('lessons/:id')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  async removeLesson(@CurrentViewer() viewer: Viewer, @Param('id') id: string) {
    await this.courses.removeLesson(viewer, id);
  }
}
