import { Body, Controller, Get, Post } from '@nestjs/common';
import { z } from 'zod';
import { provisionTenant } from '@veltris/db';
import { PrismaService } from '../core/prisma.service';
import { Platform } from '../core/decorators';
import { invalid, conflict } from '../core/errors';
import { AuditService } from '../core/audit.service';
import { validatePasswordPolicy } from '../core/auth.service';

/** Console del Super Admin: gestione dei clienti della piattaforma. Usa il client di sistema (fuori dalla RLS). */
@Controller('platform')
export class PlatformController {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  @Platform()
  @Get('tenants')
  async tenants() {
    const tenants = await this.prisma.system.tenant.findMany({ include: { _count: { select: { companies: true, users: true } } }, orderBy: { createdAt: 'desc' } });
    return tenants.map((t) => ({ id: t.id, name: t.name, plan: t.plan, status: t.status, createdAt: t.createdAt, companies: t._count.companies, users: t._count.users }));
  }

  @Platform()
  @Post('tenants')
  async create(@Body() body: unknown) {
    const r = z.object({
      tenantName: z.string().min(2), companyName: z.string().min(2), vatNumber: z.string().optional(),
      admin: z.object({ email: z.string().email(), firstName: z.string().min(1), lastName: z.string().min(1), password: z.string().min(10) }),
    }).safeParse(body);
    if (!r.success) throw invalid('Dati non validi: ' + r.error.issues.map((i) => i.path.join('.') + ' ' + i.message).join('; '));
    const pwErr = validatePasswordPolicy(r.data.admin.password);
    if (pwErr) throw invalid(pwErr);
    if (await this.prisma.system.user.findUnique({ where: { email: r.data.admin.email.toLowerCase() } })) throw conflict('Email già registrata');
    const res = await provisionTenant(this.prisma.system, r.data);
    await this.audit.logSystem({ tenantId: res.tenant.id, action: 'tenant_created', entityType: 'tenants', entityId: res.tenant.id, after: { name: res.tenant.name } });
    return { id: res.tenant.id };
  }
}
