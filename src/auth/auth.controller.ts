
import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CredentialsDto } from './auth.dto';
import { Public } from './auth.guard';
import { AuthService } from './auth.service';

@ApiTags('auth')
@Public()
@Throttle({ default: { ttl: 60_000, limit: () => Number(process.env.AUTH_RATE_LIMIT ?? 10) } })
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  register(@Body() body: CredentialsDto) {
    return this.auth.register(body);
  }

  @Post('login')
  @HttpCode(200)
  login(@Body() body: CredentialsDto) {
    return this.auth.login(body);
  }
}
