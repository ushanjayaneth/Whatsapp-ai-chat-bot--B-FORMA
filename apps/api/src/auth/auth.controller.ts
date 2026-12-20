import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  changePasswordSchema,
  loginSchema,
  mfaCodeSchema,
  mfaDisableSchema,
  mfaEnableSchema,
  updateProfileSchema,
  type ChangePasswordInput,
  type LoginInput,
  type LoginResultDto,
  type MeDto,
  type MfaCodeInput,
  type MfaDisableInput,
  type MfaEnableInput,
  type MfaEnabledDto,
  type MfaSetupDto,
  type SessionDto,
  type UpdateProfileInput,
} from '@forma/shared';
import { AllowMfaSetup, AllowPendingMfa, Auth, Public, SkipCsrf } from '../common/decorators';
import type { AuthContext } from '../common/types';
import { ParseUuid, ZodPipe } from '../common/validation';
import { ENV, type Env } from '../config/env';
import { AuthService, type ClientInfo } from './auth.service';
import { SESSION_COOKIE, SessionService } from './session.service';

const clientInfo = (req: Request): ClientInfo => ({
  ip: req.ip ?? null,
  userAgent: req.get('user-agent') ?? null,
  requestId: req.requestId,
});

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Public()
  @SkipCsrf()
  @HttpCode(200)
  @Post('login')
  async login(
    @Body(new ZodPipe(loginSchema)) body: LoginInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginResultDto> {
    // Never reuse a cookie that was already there: every sign-in starts a fresh session.
    const previous = (req.cookies as Record<string, unknown> | undefined)?.[SESSION_COOKIE];
    if (typeof previous === 'string' && previous) await this.sessions.revokeByToken(previous);
    const { result, token, expiresAt } = await this.auth.login(body, clientInfo(req));
    this.setCookie(res, token, expiresAt);
    return result;
  }

  @AllowPendingMfa()
  @SkipCsrf()
  @HttpCode(200)
  @Post('mfa/verify')
  async verifyMfa(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(mfaCodeSchema)) body: MfaCodeInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginResultDto> {
    if (auth.mfaVerified) return { status: 'ok', me: await this.auth.me(auth.userId, auth.sessionId) };
    const { me, token, expiresAt } = await this.auth.verifyMfa(auth.sessionId, auth.userId, body.code, clientInfo(req));
    this.setCookie(res, token, expiresAt);
    return { status: 'ok', me };
  }

  @AllowPendingMfa()
  @AllowMfaSetup()
  @SkipCsrf()
  @HttpCode(204)
  @Post('logout')
  async logout(@Auth() auth: AuthContext, @Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.auth.logout(auth, clientInfo(req));
    res.clearCookie(SESSION_COOKIE, this.cookieOptions());
  }

  @AllowMfaSetup()
  @Get('me')
  me(@Auth() auth: AuthContext): Promise<MeDto> {
    return this.auth.me(auth.userId, auth.sessionId);
  }

  @AllowMfaSetup()
  @Patch('profile')
  profile(@Auth() auth: AuthContext, @Body(new ZodPipe(updateProfileSchema)) body: UpdateProfileInput): Promise<MeDto> {
    return this.auth.updateProfile(auth.userId, auth.sessionId, body);
  }

  @Post('password')
  @HttpCode(200)
  async changePassword(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(changePasswordSchema)) body: ChangePasswordInput,
    @Req() req: Request,
  ): Promise<{ otherSessionsEnded: number }> {
    return this.auth.changePassword(auth, body, clientInfo(req));
  }

  @AllowMfaSetup()
  @HttpCode(200)
  @Post('mfa/setup')
  mfaSetup(@Auth() auth: AuthContext, @Req() req: Request): Promise<MfaSetupDto> {
    return this.auth.mfaSetup(auth, clientInfo(req));
  }

  @AllowMfaSetup()
  @HttpCode(200)
  @Post('mfa/enable')
  mfaEnable(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(mfaEnableSchema)) body: MfaEnableInput,
    @Req() req: Request,
  ): Promise<MfaEnabledDto> {
    return this.auth.mfaEnable(auth, body.code, clientInfo(req));
  }

  @HttpCode(204)
  @Post('mfa/disable')
  async mfaDisable(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(mfaDisableSchema)) body: MfaDisableInput,
    @Req() req: Request,
  ): Promise<void> {
    await this.auth.mfaDisable(auth, body, clientInfo(req));
  }

  @Get('sessions')
  sessionsList(@Auth() auth: AuthContext): Promise<SessionDto[]> {
    return this.auth.listSessions(auth.userId, auth.sessionId);
  }

  @HttpCode(204)
  @Post('sessions/revoke-others')
  async revokeOthers(@Auth() auth: AuthContext, @Req() req: Request): Promise<void> {
    await this.auth.revokeOtherSessions(auth, clientInfo(req));
  }

  @HttpCode(204)
  @Delete('sessions/:id')
  async revoke(@Auth() auth: AuthContext, @Param('id', ParseUuid) id: string, @Req() req: Request): Promise<void> {
    await this.auth.revokeSession(auth, id, clientInfo(req));
  }

  private cookieOptions() {
    return { httpOnly: true, secure: this.env.cookieSecure, sameSite: 'lax' as const, path: '/' };
  }

  private setCookie(res: Response, token: string, expiresAt: Date): void {
    res.cookie(SESSION_COOKIE, token, { ...this.cookieOptions(), expires: expiresAt });
  }
}
