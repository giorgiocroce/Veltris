import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Prisma } from '@veltris/db';
import type { Response } from 'express';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private log = new Logger('Errore');

  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    if (res.headersSent) return;
    if (exception instanceof HttpException) {
      const body = exception.getResponse() as any;
      const message = typeof body === 'string' ? body : Array.isArray(body?.message) ? body.message.join(', ') : body?.message;
      return res.status(exception.getStatus()).json({ message: translate(message, exception.getStatus()), details: body?.details });
    }
    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') return res.status(409).json({ message: 'Esiste già un elemento con lo stesso codice o la stessa combinazione di valori' });
      if (exception.code === 'P2003') return res.status(409).json({ message: 'Operazione non possibile: il dato è collegato ad altri elementi' });
      if (exception.code === 'P2025') return res.status(404).json({ message: 'Elemento non trovato' });
    }
    this.log.error(exception instanceof Error ? exception.stack : String(exception));
    return res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({ message: 'Si è verificato un errore imprevisto. Riprova; se il problema persiste contatta l’assistenza.' });
  }
}

function translate(msg: string | undefined, status: number) {
  if (msg && !/^(Cannot|Not Found|Forbidden|Unauthorized)/.test(msg)) return msg;
  if (status === 404) return 'Risorsa non trovata';
  if (status === 403) return 'Accesso negato';
  if (status === 401) return 'Accesso richiesto';
  return msg || 'Richiesta non valida';
}
