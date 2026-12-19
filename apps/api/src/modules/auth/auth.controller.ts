import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthenticatedUser } from './auth.types';
import { JwtAuthGuard } from './jwt-auth.guard';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  async register(
    @Body()
    body: {
      username: string;
      email: string;
      password: string;
      referralCode: string;
      bep20WalletAddress?: string;
    },
  ) {
    return this.authService.registerMember(body);
  }

  @Post('login')
  async login(@Body() body: { usernameOrEmail: string; password: string }) {
    return this.authService.login(body);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@Req() req: { user: AuthenticatedUser }) {
    return req.user;
  }

  @Post('change-password')
  @UseGuards(JwtAuthGuard)
  async changePassword(
    @Req() req: { user: AuthenticatedUser },
    @Body() body: { currentPassword: string; newPassword: string },
  ) {
    return this.authService.changePassword({
      userId: req.user.userId,
      currentPassword: body.currentPassword,
      newPassword: body.newPassword,
    });
  }
}
