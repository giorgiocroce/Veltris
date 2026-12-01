import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { AuthService, SESSION_COOKIE } from './auth.service';
import { PrismaService } from './prisma.service';
import { IS_PUBLIC, PERMS, PLATFORM, PRE_MFA } from './decorators';
import { AppError, forbidden } from './errors';
import type { RequestContext } from './context';

export const COMPANY_HEADER = 'x-company-id';
export const CSRF_HEADER = 'x-veltris-csrf';

/**
 * Pipeline di ogni richiesta: autenticazione → risoluzione tenant e azienda → controllo permessi.
 * Il contesto risultante viene usato dall'interceptor per aprire la transazione con RLS.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private reflector: Reflector, private auth: AuthService, private prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request & { ctx?: RequestContext; session?: any }>();
    const meta = <T>(key: string) => this.reflector.getAllAndOverride<T>(key, [context.getHandler(), context.getClass()]);

    // Difesa CSRF: le richieste che modificano dati devono portare un header personalizzato
    // (un sito esterno non può impostarlo senza CORS); il cookie è inoltre SameSite=Lax.
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers[CSRF_HEADER] !== '1') {
      throw new AppError('Richiesta non valida', HttpStatus.FORBIDDEN);
    }
    if (meta<boolean>(IS_PUBLIC)) return true;

    const token = req.cookies?.[SESSION_COOKIE];
    if (!token) throw new AppError('Sessione scaduta, effettua di nuovo l’accesso', HttpStatus.UNAUTHORIZED);
    const session = await this.auth.resolveSession(token);
    if (!session) throw new AppError('Sessione scaduta, effettua di nuovo l’accesso', HttpStatus.UNAUTHORIZED);
    req.session = session;
    const u = session.user;
    const preMfa = meta<boolean>(PRE_MFA);
    if (!session.mfaPassed && !preMfa) throw new AppError('Verifica in due passaggi richiesta', HttpStatus.UNAUTHORIZED, { mfaRequired: true });
    if (u.mustChangePassword && !preMfa) throw new AppError('Devi cambiare la password prima di continuare', HttpStatus.FORBIDDEN, { mustChangePassword: true });

    const user = {
      id: u.id, email: u.email, firstName: u.firstName, lastName: u.lastName, tenantId: u.tenantId,
      isSuperAdmin: u.isSuperAdmin, mfaEnabled: u.mfaEnabled, mustChangePassword: u.mustChangePassword,
    };

    if (meta<boolean>(PLATFORM)) {
      if (!u.isSuperAdmin) throw forbidden();
      return true;
    }
    if (preMfa && (!session.mfaPassed || u.mustChangePassword || !u.tenantId)) return true;
    if (!u.tenantId) {
      if (preMfa) return true;
      throw new AppError('Il Super Admin opera dalla console di piattaforma', HttpStatus.FORBIDDEN, { platformOnly: true });
    }

    // Risoluzione azienda: header esplicito, altrimenti la prima a cui l'utente ha accesso
    const memberships = await this.prisma.system.membership.findMany({
      where: { userId: u.id, tenantId: u.tenantId, company: { deletedAt: null } },
      include: { company: true, role: { include: { permissions: true } } },
      orderBy: { company: { name: 'asc' } },
    });
    if (!memberships.length) throw forbidden('Il tuo utente non è abilitato su nessuna azienda');
    const wanted = (req.headers[COMPANY_HEADER] as string | undefined) || undefined;
    const m = (wanted && memberships.find((x) => x.companyId === wanted)) || memberships[0];
    if (wanted && m.companyId !== wanted) throw forbidden('Non hai accesso a questa azienda');

    const employee = await this.prisma.system.employee.findFirst({ where: { userId: u.id, companyId: m.companyId, deletedAt: null }, select: { id: true } });

    const ctx: RequestContext = {
      user,
      sessionId: session.id,
      tenantId: u.tenantId,
      companyId: m.companyId,
      roleKey: m.role.key,
      roleName: m.role.name,
      perms: new Set(m.role.permissions.map((p) => p.permissionCode)),
      dataScope: m.dataScope === 'assigned' ? 'assigned' : 'all',
      employeeId: employee?.id ?? null,
      ip: (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.ip || null,
    };
    req.ctx = ctx;

    const required = meta<{ all?: string[]; any?: string[] }>(PERMS);
    if (required?.all && !required.all.every((p) => ctx.perms.has(p))) throw forbidden();
    if (required?.any && !required.any.some((p) => ctx.perms.has(p))) throw forbidden();
    return true;
  }
}
