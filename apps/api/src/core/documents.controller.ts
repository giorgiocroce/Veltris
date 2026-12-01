import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Res, StreamableFile, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { z } from 'zod';
import { getResource } from '@veltris/shared';
import { syncDeadlines } from '@veltris/db';
import { ctx, db } from './context';
import { Perm } from './decorators';
import { invalid, notFound } from './errors';
import { StorageService } from './storage.service';
import { AuditService } from './audit.service';
import { ResourceService } from './resource.service';
import { toDate } from './serialize';

const MAX_SIZE = 25 * 1024 * 1024;
const ALLOWED = /\.(pdf|docx?|xlsx?|csv|txt|jpe?g|png|webp|dwg|dxf|zip|p7m|odt|ods)$/i;
const MAGIC: [RegExp, number[]][] = [
  [/\.pdf$/i, [0x25, 0x50, 0x44, 0x46]],
  [/\.(docx|xlsx|zip|odt|ods)$/i, [0x50, 0x4b]],
  [/\.png$/i, [0x89, 0x50, 0x4e, 0x47]],
  [/\.jpe?g$/i, [0xff, 0xd8, 0xff]],
];
export const DOC_CATEGORIES = ['generale', 'tecnico', 'contratto', 'sicurezza', 'amministrativo', 'personale', 'fiscale', 'altro'];

const upload = FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_SIZE, files: 1 } });

function checkFile(file?: Express.Multer.File) {
  if (!file) throw invalid('Nessun file caricato');
  const name = Buffer.from(file.originalname, 'latin1').toString('utf8');
  if (!ALLOWED.test(name)) throw invalid('Tipo di file non ammesso');
  for (const [re, sig] of MAGIC) if (re.test(name) && !sig.every((b, i) => file.buffer[i] === b)) throw invalid('Il contenuto del file non corrisponde alla sua estensione');
  return name;
}

@Controller('documents')
export class DocumentsController {
  constructor(private storage: StorageService, private audit: AuditService, private resources: ResourceService) {}

  @Get()
  @Perm('core.document.view')
  async list(@Query() q: Record<string, string>) {
    const c = ctx();
    const and: object[] = [{ companyId: c.companyId }, { deletedAt: null }];
    if (q.entityType && q.entityId) and.push({ links: { some: { entityType: q.entityType, entityId: q.entityId } } });
    if (q.category) and.push({ category: q.category });
    if (q.q) and.push({ name: { contains: q.q, mode: 'insensitive' } });
    if (q.id) and.push({ id: q.id });
    const items = await db().document.findMany({ where: { AND: and }, include: { links: true, versions: { orderBy: { versionNo: 'desc' }, select: { versionNo: true, createdAt: true, size: true } } }, orderBy: { createdAt: 'desc' }, take: 500 });
    // Etichette leggibili per i collegamenti
    const out = [];
    for (const d of items) {
      const links = [];
      for (const l of d.links) {
        const def = getResource(l.entityType);
        let title = '';
        if (def) {
          const r = await (db() as any)[def.model].findFirst({ where: { id: l.entityId } });
          title = r ? def.titleFields.map((t) => r[t]).filter((x: unknown) => x != null).map((x: unknown) => (x instanceof Date ? x.toISOString().slice(0, 10) : String(x))).join(' · ') : '(eliminato)';
        }
        links.push({ ...l, label: def?.label ?? l.entityType, title });
      }
      out.push({ ...d, links });
    }
    return out;
  }

  @Post()
  @Perm('core.document.create')
  @UseInterceptors(upload)
  async upload(@UploadedFile() file: Express.Multer.File, @Body() body: Record<string, string>) {
    const c = ctx();
    const filename = checkFile(file);
    const meta = z.object({ name: z.string().max(200).optional(), category: z.enum(DOC_CATEGORIES as [string, ...string[]]).default('generale'), description: z.string().max(2000).optional(), expiresAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal('')), entityType: z.string().optional(), entityId: z.string().uuid().optional() }).safeParse(body);
    if (!meta.success) throw invalid('Dati del documento non validi');
    const m = meta.data;
    if (m.entityType && m.entityId) await this.checkEntity(m.entityType, m.entityId);
    const stored = await this.storage.put(c.tenantId, file.buffer);
    const doc = await db().document.create({
      data: {
        tenantId: c.tenantId, companyId: c.companyId, name: m.name || filename, category: m.category, description: m.description, storageKey: stored.key,
        mimeType: file.mimetype || 'application/octet-stream', size: file.size, sha256: stored.sha256, expiresAt: m.expiresAt ? toDate(m.expiresAt) : null, createdById: c.user.id,
        versions: { create: { tenantId: c.tenantId, versionNo: 1, storageKey: stored.key, mimeType: file.mimetype || 'application/octet-stream', size: file.size, sha256: stored.sha256, createdById: c.user.id } },
        links: m.entityType && m.entityId ? { create: { tenantId: c.tenantId, entityType: m.entityType, entityId: m.entityId } } : undefined,
      },
    });
    await this.audit.log('upload', 'documents', doc.id, undefined, { name: doc.name, size: doc.size, sha256: doc.sha256 });
    if (doc.expiresAt) await syncDeadlines(db() as any, c.tenantId, c.companyId);
    return doc;
  }

  @Post(':id/versions')
  @Perm('core.document.update')
  @UseInterceptors(upload)
  async newVersion(@Param('id') id: string, @UploadedFile() file: Express.Multer.File) {
    const c = ctx();
    checkFile(file);
    const doc = await this.find(id);
    const stored = await this.storage.put(c.tenantId, file.buffer);
    const versionNo = doc.versionNo + 1;
    await db().documentVersion.create({ data: { tenantId: c.tenantId, documentId: id, versionNo, storageKey: stored.key, mimeType: file.mimetype, size: file.size, sha256: stored.sha256, createdById: c.user.id } });
    const updated = await db().document.update({ where: { id }, data: { versionNo, storageKey: stored.key, mimeType: file.mimetype, size: file.size, sha256: stored.sha256, version: { increment: 1 }, updatedById: c.user.id } });
    await this.audit.log('new_version', 'documents', id, { versionNo: doc.versionNo }, { versionNo });
    return updated;
  }

  @Get(':id/download')
  @Perm('core.document.view')
  async download(@Param('id') id: string, @Query('v') v: string | undefined, @Res({ passthrough: true }) res: any) {
    const doc = await this.find(id);
    let key = doc.storageKey;
    let mime = doc.mimeType;
    if (v) {
      const ver = await db().documentVersion.findFirst({ where: { documentId: id, versionNo: Number(v) } });
      if (!ver) throw notFound('Versione non trovata');
      key = ver.storageKey;
      mime = ver.mimeType;
    }
    const buf = await this.storage.get(key);
    await this.audit.log('download', 'documents', id, undefined, { versionNo: v ? Number(v) : doc.versionNo });
    res.setHeader('Content-Type', mime);
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(doc.name)}`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return new StreamableFile(buf);
  }

  @Patch(':id')
  @Perm('core.document.update')
  async update(@Param('id') id: string, @Body() body: unknown) {
    const c = ctx();
    const doc = await this.find(id);
    const d = z.object({ name: z.string().min(1).max(200).optional(), category: z.enum(DOC_CATEGORIES as [string, ...string[]]).optional(), description: z.string().max(2000).nullish(), expiresAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish().or(z.literal('')) }).safeParse(body);
    if (!d.success) throw invalid('Dati non validi');
    const updated = await db().document.update({ where: { id }, data: { ...d.data, expiresAt: d.data.expiresAt === undefined ? undefined : d.data.expiresAt ? toDate(d.data.expiresAt) : null, version: { increment: 1 }, updatedById: c.user.id } });
    await this.audit.log('update', 'documents', id, doc, updated);
    await syncDeadlines(db() as any, c.tenantId, c.companyId);
    return updated;
  }

  @Post(':id/links')
  @Perm('core.document.update')
  async link(@Param('id') id: string, @Body() body: { entityType?: string; entityId?: string }) {
    const c = ctx();
    await this.find(id);
    if (!body?.entityType || !body?.entityId) throw invalid('Collegamento non valido');
    await this.checkEntity(body.entityType, body.entityId);
    const l = await db().documentLink.upsert({ where: { documentId_entityType_entityId: { documentId: id, entityType: body.entityType, entityId: body.entityId } }, update: {}, create: { tenantId: c.tenantId, documentId: id, entityType: body.entityType, entityId: body.entityId } });
    await this.audit.log('link', 'documents', id, undefined, { entityType: body.entityType, entityId: body.entityId });
    return l;
  }

  @Delete(':id/links/:linkId')
  @Perm('core.document.update')
  async unlink(@Param('id') id: string, @Param('linkId') linkId: string) {
    await this.find(id);
    await db().documentLink.deleteMany({ where: { id: linkId, documentId: id } });
    await this.audit.log('unlink', 'documents', id, { linkId }, undefined);
    return { ok: true };
  }

  @Delete(':id')
  @Perm('core.document.delete')
  async remove(@Param('id') id: string) {
    const c = ctx();
    const doc = await this.find(id);
    await db().document.update({ where: { id }, data: { deletedAt: new Date(), updatedById: c.user.id } });
    await this.audit.log('delete', 'documents', id, { name: doc.name }, undefined);
    await syncDeadlines(db() as any, c.tenantId, c.companyId);
    return { ok: true };
  }

  private async find(id: string) {
    const doc = await db().document.findFirst({ where: { id, companyId: ctx().companyId, deletedAt: null } });
    if (!doc) throw notFound('Documento non trovato');
    return doc;
  }

  private async checkEntity(entityType: string, entityId: string) {
    const def = getResource(entityType);
    if (!def || !def.attachable) throw invalid('Non è possibile allegare documenti a questo elemento');
    await this.resources.findScoped(def, entityId, false);
  }
}
