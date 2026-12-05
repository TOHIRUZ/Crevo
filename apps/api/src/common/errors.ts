import { HttpException, HttpStatus } from '@nestjs/common';

/**
 * Ошибка API с машинным кодом: клиенты (сайт, iOS, Android, TV) решают по `error`,
 * что показать, а `message` нужен людям.
 */
export class ApiError extends HttpException {
  constructor(status: HttpStatus, code: string, message?: string) {
    super(
      { statusCode: status, error: code, message: message ?? code },
      status,
    );
  }
}

export const notFound = (what: string) =>
  new ApiError(HttpStatus.NOT_FOUND, 'not_found', `${what} не найден`);
export const forbidden = (code = 'forbidden') =>
  new ApiError(HttpStatus.FORBIDDEN, code);
export const conflict = (code: string) =>
  new ApiError(HttpStatus.CONFLICT, code);
export const badRequest = (code: string, message?: string) =>
  new ApiError(HttpStatus.BAD_REQUEST, code, message);
