import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { PrismaService } from './core/prisma.service';
import { AuthService } from './core/auth.service';
import { AuthGuard } from './core/auth.guard';
import { TxInterceptor } from './core/tx.interceptor';
import { AllExceptionsFilter } from './core/exception.filter';
import { AuditService } from './core/audit.service';
import { ResourceService } from './core/resource.service';
import { ExportService } from './core/export.service';
import { StorageService } from './core/storage.service';
import { AuthController } from './core/auth.controller';
import { AdminController } from './core/admin.controller';
import { ResourceController } from './core/resource.controller';
import { MiscController } from './core/misc.controller';
import { DocumentsController } from './core/documents.controller';
import { AnalyticsService } from './modules/analytics.service';
import { ImportService } from './modules/import.service';
import { FinanceController } from './modules/finance.controller';
import { OperationsController } from './modules/operations.controller';
import { PeopleController } from './modules/people.controller';
import { SafetyController } from './modules/safety.controller';
import { IntelligenceController } from './modules/intelligence.controller';
import { PlatformController } from './modules/platform.controller';

@Module({
  controllers: [
    AuthController, AdminController, MiscController, DocumentsController,
    FinanceController, OperationsController, PeopleController, SafetyController, IntelligenceController, PlatformController,
    ResourceController, // per ultimo: le rotte generiche /r/:key non devono oscurare quelle specifiche
  ],
  providers: [
    PrismaService, AuthService, AuditService, ResourceService, ExportService, StorageService, AnalyticsService, ImportService,
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_INTERCEPTOR, useClass: TxInterceptor },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
