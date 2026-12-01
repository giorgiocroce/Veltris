import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@veltris/db';

/**
 * Due connessioni distinte, per scelta (ADR 0003):
 * - system: utente proprietario del database, NON soggetto a RLS. Usato solo per autenticazione,
 *   sessioni e funzioni di piattaforma del Super Admin.
 * - app: utente applicativo soggetto a RLS. Ogni richiesta autenticata lavora qui, in una transazione
 *   con app.tenant_id impostato: anche un filtro dimenticato nel codice non può leggere dati di altri clienti.
 */
@Injectable()
export class PrismaService implements OnModuleDestroy {
  readonly system = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });
  readonly app = new PrismaClient({ datasourceUrl: process.env.APP_DATABASE_URL || process.env.DATABASE_URL });

  async onModuleDestroy() {
    await Promise.all([this.system.$disconnect(), this.app.$disconnect()]);
  }
}
