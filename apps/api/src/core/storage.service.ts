import { Injectable, Logger } from '@nestjs/common';
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

/**
 * Archivio documentale. Driver su file system locale (volume Docker); i file sono cifrati con AES-256-GCM
 * quando STORAGE_ENCRYPTION_KEY è impostata. Nessun file è mai servito direttamente: il download passa dall'API,
 * che verifica sessione e permessi. Un driver S3 compatibile può sostituire questa classe senza toccare il resto.
 */
@Injectable()
export class StorageService {
  private log = new Logger('Storage');
  private root = resolve(process.env.STORAGE_DIR || './storage');
  private key = process.env.STORAGE_ENCRYPTION_KEY ? createHash('sha256').update(process.env.STORAGE_ENCRYPTION_KEY).digest() : null;

  constructor() {
    if (!this.key) this.log.warn('STORAGE_ENCRYPTION_KEY non impostata: i documenti sono salvati senza cifratura');
  }

  async put(tenantId: string, data: Buffer): Promise<{ key: string; sha256: string }> {
    const sha256 = createHash('sha256').update(data).digest('hex');
    const key = `${tenantId}/${randomUUID()}`;
    const path = this.path(key);
    await mkdir(dirname(path), { recursive: true });
    let payload = data;
    if (this.key) {
      const iv = randomBytes(12);
      const c = createCipheriv('aes-256-gcm', this.key, iv);
      const enc = Buffer.concat([c.update(data), c.final()]);
      payload = Buffer.concat([Buffer.from('VEN1'), iv, c.getAuthTag(), enc]);
    }
    await writeFile(path, payload, { mode: 0o600 });
    return { key, sha256 };
  }

  async get(key: string): Promise<Buffer> {
    const raw = await readFile(this.path(key));
    if (raw.subarray(0, 4).toString() !== 'VEN1') return raw;
    if (!this.key) throw new Error('Documento cifrato ma chiave non configurata');
    const iv = raw.subarray(4, 16);
    const tag = raw.subarray(16, 32);
    const d = createDecipheriv('aes-256-gcm', this.key, iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(raw.subarray(32)), d.final()]);
  }

  private path(key: string) {
    if (!/^[0-9a-f-]{36}\/[0-9a-f-]{36}$/i.test(key)) throw new Error('Chiave di archivio non valida');
    return join(this.root, key);
  }
}
