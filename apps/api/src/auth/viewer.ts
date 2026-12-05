import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { Viewer } from '../domain/access.js';

export type RequestWithViewer = Request & { viewer?: Viewer | null };

/** Текущий пользователь, которого положил AuthGuard (или null для гостя на открытых маршрутах). */
export const CurrentViewer = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): Viewer | null =>
    ctx.switchToHttp().getRequest<RequestWithViewer>().viewer ?? null,
);
