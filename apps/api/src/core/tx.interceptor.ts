import { CallHandler, ExecutionContext, Injectable, NestInterceptor, StreamableFile } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { from, lastValueFrom, Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { als, RequestContext } from './context';
import { PrismaService } from './prisma.service';
import { NO_TX } from './decorators';
import { serialize } from './serialize';

/**
 * Esegue ogni richiesta autenticata in UNA transazione sul client applicativo con
 * app.tenant_id impostato: le policy RLS di PostgreSQL filtrano per cliente anche se il codice sbagliasse un filtro.
 * Se la richiesta fallisce, la transazione viene annullata per intero (dati e audit).
 */
@Injectable()
export class TxInterceptor implements NestInterceptor {
  constructor(private prisma: PrismaService, private reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<{ ctx?: RequestContext }>();
    const c = req.ctx;
    const noTx = this.reflector.getAllAndOverride<boolean>(NO_TX, [context.getHandler(), context.getClass()]);
    if (!c) return next.handle().pipe(map((v) => (v instanceof StreamableFile ? v : serialize(v))));
    if (noTx) return new Observable((sub) => als.run(c, () => next.handle().subscribe(sub)));
    return from(
      this.prisma.app.$transaction(
        async (tx) => {
          await tx.$executeRaw`SELECT set_config('app.tenant_id', ${c.tenantId}, true), set_config('app.user_id', ${c.user.id}, true)`;
          c.tx = tx;
          return als.run(c, () => lastValueFrom(next.handle(), { defaultValue: undefined }));
        },
        { timeout: 120_000, maxWait: 10_000 },
      ),
    ).pipe(map((v) => (v instanceof StreamableFile ? v : serialize(v))));
  }
}
