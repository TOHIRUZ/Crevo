import {
  Body,
  Controller,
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
  type HomeworkUploadInput,
  type QuizAttemptInput,
  type ReviewHomeworkInput,
  type SubmitHomeworkInput,
  homeworkUploadSchema,
  quizAttemptInputSchema,
  reviewHomeworkSchema,
  submitHomeworkSchema,
} from '@crevo/shared';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentViewer } from '../auth/viewer.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Viewer } from '../domain/access.js';
import { CourseTasksService } from './course-tasks.service.js';
import { HomeworkFilesService } from './homework-files.service.js';

/** Тесты и домашние задания к урокам. Задание и тест видно в GET /lessons/:id. */
@Controller()
@UseGuards(AuthGuard)
export class CourseTasksController {
  constructor(
    @Inject(CourseTasksService) private readonly tasks: CourseTasksService,
    @Inject(HomeworkFilesService)
    private readonly files: HomeworkFilesService,
  ) {}

  @Post('lessons/:id/quiz/attempts')
  @HttpCode(200)
  attemptQuiz(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body(new ZodPipe(quizAttemptInputSchema)) body: QuizAttemptInput,
  ) {
    return this.tasks.attemptQuiz(viewer, id, body);
  }

  /** Сдать работу. Файлы сначала загружаются: POST /homework/uploads, PUT, POST /homework/files/:id/complete. */
  @Put('lessons/:id/homework')
  submitHomework(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body(new ZodPipe(submitHomeworkSchema)) body: SubmitHomeworkInput,
  ) {
    return this.tasks.submitHomework(viewer, id, body);
  }

  @Post('homework/uploads')
  createUpload(
    @CurrentViewer() viewer: Viewer,
    @Body(new ZodPipe(homeworkUploadSchema)) body: HomeworkUploadInput,
  ) {
    return this.files.createUpload(viewer, body);
  }

  @Post('homework/files/:id/complete')
  @HttpCode(200)
  completeUpload(@CurrentViewer() viewer: Viewer, @Param('id') id: string) {
    return this.files.complete(viewer, id);
  }

  /** Студия: работы учеников. status=submitted|accepted|returned, courseId, cursor. */
  @Get('studio/homework')
  studioList(
    @CurrentViewer() viewer: Viewer,
    @Query('status') status?: string,
    @Query('courseId') courseId?: string,
    @Query('cursor') cursor?: string,
  ) {
    return this.tasks.studioList(viewer, { status, courseId, cursor });
  }

  @Patch('homework/:id')
  review(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body(new ZodPipe(reviewHomeworkSchema)) body: ReviewHomeworkInput,
  ) {
    return this.tasks.review(viewer, id, body);
  }
}
