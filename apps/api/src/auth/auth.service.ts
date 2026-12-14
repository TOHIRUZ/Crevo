import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { HttpStatus } from '@nestjs/common';
import type { LoginInput, RegisterInput } from '@crevo/shared';
import { ApiError, conflict } from '../common/errors.js';
import type { ClientPlatform } from '../activity/client.js';
import { isAdminEmail } from '../admin/admin-emails.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { hashPassword, verifyPassword } from './password.js';

type UserRow = {
  id: string;
  email: string;
  displayName: string;
  role: string;
  createdAt: Date;
};

export function publicUser(u: UserRow) {
  return {
    id: u.id,
    email: u.email,
    displayName: u.displayName,
    role: u.role,
    createdAt: u.createdAt,
  };
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(JwtService) private readonly jwt: JwtService,
  ) {}

  async register(
    input: RegisterInput,
    signup: {
      signupClient?: ClientPlatform;
      signupCountry?: string | null;
      signupRegion?: string | null;
    } = {},
  ) {
    const exists = await this.db.user.findUnique({
      where: { email: input.email },
    });
    if (exists) throw conflict('email_taken');
    const user = await this.db.user.create({
      data: {
        email: input.email,
        displayName: input.displayName,
        passwordHash: await hashPassword(input.password),
        ...(isAdminEmail(input.email) ? { role: 'admin' as const } : {}),
        ...signup,
      },
    });
    return {
      token: await this.jwt.signAsync({ sub: user.id }),
      user: publicUser(user),
    };
  }

  async login(input: LoginInput) {
    const user = await this.db.user.findUnique({
      where: { email: input.email },
    });
    if (!user || !(await verifyPassword(input.password, user.passwordHash))) {
      throw new ApiError(HttpStatus.UNAUTHORIZED, 'invalid_credentials');
    }
    if (user.blockedAt)
      throw new ApiError(HttpStatus.FORBIDDEN, 'account_blocked');
    return {
      token: await this.jwt.signAsync({ sub: user.id }),
      user: publicUser(user),
    };
  }

  async me(userId: string) {
    const user = await this.db.user.findUniqueOrThrow({
      where: { id: userId },
      include: { creatorProfile: true },
    });
    return { user: publicUser(user), creatorProfile: user.creatorProfile };
  }
}
