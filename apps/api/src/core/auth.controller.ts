import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { MODULES } from '@veltris/shared';
import { AuthService, SESSION_COOKIE } from './auth.service';
import { PrismaService } from './prisma.service';
import { Public, PreMfa } from './decorators';
import { invalid } from './errors';
import type { RequestContext } from './context';

const cookieOpts = () => ({
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.COOKIE_SECURE === 'true',
  path: '/',
  maxAge: 12 * 60 * 60 * 1000,
});

@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService, private prisma: PrismaService) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body() body: unknown, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const p = z.object({ email: z.string().email('Email non valida'), password: z.string().min(1, 'Inserisci la password') }).safeParse(body);
    if (!p.success) throw invalid(p.error.issues[0].message);
    const ip = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.ip || null;
    const r = await this.auth.login(p.data.email, p.data.password, ip, req.headers['user-agent'] ?? null);
    res.cookie(SESSION_COOKIE, r.token, cookieOpts());
    return { mfaRequired: r.mfaRequired, mustChangePassword: r.mustChangePassword };
  }

  @Public()
  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const t = req.cookies?.[SESSION_COOKIE];
    if (t) await this.auth.logout(t);
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  }

  @PreMfa()
  @Post('mfa/verify')
  @HttpCode(200)
  async mfaVerify(@Body() body: { code?: string }, @Req() req: any) {
    if (!body?.code) throw invalid('Inserisci il codice');
    await this.auth.mfaVerify(req.session.id, req.session.userId, body.code);
    return { ok: true };
  }

  @PreMfa()
  @Post('password')
  @HttpCode(200)
  async changePassword(@Body() body: { current?: string; next?: string }, @Req() req: any) {
    if (!req.session.mfaPassed) throw invalid('Completa prima la verifica in due passaggi');
    await this.auth.changePassword(req.session.userId, body?.current ?? '', body?.next ?? '', req.session.id);
    return { ok: true };
  }

  @Post('mfa/setup')
  @HttpCode(200)
  mfaSetup(@Req() req: any) {
    return this.auth.mfaSetup(req.session.userId);
  }

  @Post('mfa/enable')
  @HttpCode(200)
  async mfaEnable(@Body() body: { code?: string }, @Req() req: any) {
    await this.auth.mfaEnable(req.session.userId, body?.code ?? '');
    return { ok: true };
  }

  @Post('mfa/disable')
  @HttpCode(200)
  async mfaDisable(@Body() body: { password?: string }, @Req() req: any) {
    await this.auth.mfaDisable(req.session.userId, body?.password ?? '');
    return { ok: true };
  }

  /** Stato della sessione e contesto di lavoro: utente, aziende accessibili, ruolo e permessi. */
  @PreMfa()
  @Get('me')
  async me(@Req() req: Request & { ctx?: RequestContext; session?: any }) {
    const s = req.session;
    const u = s.user;
    const base = {
      user: { id: u.id, email: u.email, firstName: u.firstName, lastName: u.lastName, isSuperAdmin: u.isSuperAdmin, mfaEnabled: u.mfaEnabled },
      mfaRequired: !s.mfaPassed,
      mustChangePassword: u.mustChangePassword,
    };
    if (!req.ctx) return { ...base, companies: [], company: null, permissions: [], modules: [] };
    const c = req.ctx;
    const memberships = await this.prisma.system.membership.findMany({
      where: { userId: u.id, tenantId: c.tenantId, company: { deletedAt: null } },
      include: { company: { select: { id: true, name: true } }, role: { select: { name: true } } },
      orderBy: { company: { name: 'asc' } },
    });
    const tenant = await this.prisma.system.tenant.findUnique({ where: { id: c.tenantId }, select: { name: true } });
    const perms = [...c.perms];
    const modules = Object.keys(MODULES).filter((m) => perms.some((p) => p.startsWith(`${m}.`)));
    return {
      ...base,
      tenant: tenant?.name,
      companies: memberships.map((m) => ({ id: m.company.id, name: m.company.name, role: m.role.name })),
      company: memberships.find((m) => m.companyId === c.companyId)?.company ?? null,
      role: { key: c.roleKey, name: c.roleName },
      dataScope: c.dataScope,
      employeeId: c.employeeId,
      permissions: perms,
      modules,
    };
  }
}
