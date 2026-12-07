import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller.js';
import { AuthGuard, OptionalAuthGuard } from './auth.guard.js';
import { AuthService } from './auth.service.js';
import { TvLoginService } from './tv-login.service.js';

function jwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === 'production')
    throw new Error('Не задан JWT_SECRET');
  return 'dev-only-insecure-secret';
}

/**
 * ДОГАДКА: вход по email и паролю, токен на 30 дней без refresh-токенов.
 * Вход на ТВ: по коду, который зритель подтверждает на сайте (tv-login.service.ts).
 * Вход через Apple/Google добавим отдельно.
 */
@Global()
@Module({
  imports: [
    JwtModule.register({
      secret: jwtSecret(),
      signOptions: { expiresIn: '30d' },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, TvLoginService, AuthGuard, OptionalAuthGuard],
  exports: [JwtModule, AuthGuard, OptionalAuthGuard],
})
export class AuthModule {}
