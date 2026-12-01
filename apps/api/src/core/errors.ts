import { HttpException, HttpStatus } from '@nestjs/common';

export class AppError extends HttpException {
  constructor(message: string, status = HttpStatus.BAD_REQUEST, details?: unknown) {
    super({ message, details }, status);
  }
}
export const forbidden = (msg = 'Non hai i permessi per questa operazione') => new AppError(msg, HttpStatus.FORBIDDEN);
export const notFound = (msg = 'Elemento non trovato') => new AppError(msg, HttpStatus.NOT_FOUND);
export const conflict = (msg: string) => new AppError(msg, HttpStatus.CONFLICT);
export const invalid = (msg: string, details?: unknown) => new AppError(msg, HttpStatus.UNPROCESSABLE_ENTITY, details);
