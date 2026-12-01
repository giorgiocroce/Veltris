import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { PERMISSIONS, DEFAULT_ROLES } from '@veltris/shared';

/** Allinea la tabella `permissions` al catalogo definito nel codice. Va eseguita con il client di sistema. */
export async function syncPermissions(prisma: PrismaClient) {
  for (const p of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { code: p.code },
      update: { module: p.module, resource: p.resource, action: p.action, description: p.description },
      create: p,
    });
  }
  const codes = PERMISSIONS.map((p) => p.code);
  await prisma.permission.deleteMany({ where: { code: { notIn: codes } } });
}

export interface ProvisionInput {
  tenantName: string;
  companyName: string;
  vatNumber?: string;
  admin: { email: string; firstName: string; lastName: string; password: string };
}

/** Crea un nuovo cliente (tenant) con la prima azienda, i ruoli standard e il Company Admin. */
export async function provisionTenant(prisma: PrismaClient, input: ProvisionInput) {
  return prisma.$transaction(async (tx) => {
    const tenant = await tx.tenant.create({ data: { name: input.tenantName } });
    const company = await tx.company.create({
      data: { tenantId: tenant.id, name: input.companyName, vatNumber: input.vatNumber },
    });
    const roles: Record<string, string> = {};
    for (const r of DEFAULT_ROLES) {
      const role = await tx.role.create({
        data: { tenantId: tenant.id, key: r.key, name: r.name, description: r.description, isSystem: true },
      });
      roles[r.key] = role.id;
      await tx.rolePermission.createMany({
        data: r.permissions.map((code) => ({ roleId: role.id, permissionCode: code, tenantId: tenant.id })),
      });
    }
    const admin = await tx.user.create({
      data: {
        tenantId: tenant.id,
        email: input.admin.email.toLowerCase(),
        firstName: input.admin.firstName,
        lastName: input.admin.lastName,
        passwordHash: await bcrypt.hash(input.admin.password, 12),
        mustChangePassword: true,
      },
    });
    await tx.membership.create({
      data: { tenantId: tenant.id, userId: admin.id, companyId: company.id, roleId: roles.company_admin, dataScope: 'all' },
    });
    return { tenant, company, admin, roles };
  });
}
