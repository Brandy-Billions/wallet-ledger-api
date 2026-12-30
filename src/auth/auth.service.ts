import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { compare, hash } from 'bcryptjs';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CredentialsDto } from './auth.dto';

const ROUNDS = 10;

@Injectable()
export class AuthService {
  // Compared against when the email is unknown, so both failures take about the same time.
  private readonly dummyHash = hash('no-such-user', ROUNDS);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async register({ email, password }: CredentialsDto) {
    try {
      const user = await this.prisma.user.create({
        data: { email, passwordHash: await hash(password, ROUNDS) },
      });
      return this.issueToken(user.id);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Email is already registered');
      }
      throw error;
    }
  }

  async login({ email, password }: CredentialsDto) {
    const user = await this.prisma.user.findUnique({ where: { email } });
    const matches = await compare(password, user?.passwordHash ?? (await this.dummyHash));
    if (!user || !matches) throw new UnauthorizedException('Wrong email or password');
    return this.issueToken(user.id);
  }

  private async issueToken(userId: string) {
    return { accessToken: await this.jwt.signAsync({ sub: userId }) };
  }
}
