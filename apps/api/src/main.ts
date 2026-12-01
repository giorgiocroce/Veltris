import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';

async function bootstrap() {
  for (const v of ['DATABASE_URL']) if (!process.env[v]) throw new Error(`Variabile d'ambiente mancante: ${v}`);
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ['error', 'warn', 'log'] });
  app.setGlobalPrefix('api');
  app.use(helmet());
  app.use(cookieParser());
  const express = app.getHttpAdapter().getInstance();
  express.set('trust proxy', 1);
  express.disable('x-powered-by');
  app.useBodyParser('json', { limit: '2mb' });
  app.enableShutdownHooks();
  const port = Number(process.env.API_PORT || 4000);
  await app.listen(port, '0.0.0.0');
  new Logger('VELTRIS').log(`API in ascolto sulla porta ${port}`);
}
bootstrap();
