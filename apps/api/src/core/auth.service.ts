import { Injectable, HttpStatus } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { authenticator } from 'otplib';
import QRCode from 'qrcode';
import { PrismaService } from './prisma.service';
import { AuditService } from './audit.service';
import { AppError } from './errors';

export const SESSION_COOKIE = 'veltris_session';
const ABSOLUTE_TTL_MS = 12 * 60 * 60 * 1000; // 12 ore
const IDLE_TTL_MS = 2 * 60 * 60 * 1000; // 2 ore di inattività
const MAX_FAILED = 5;
const LOCK_MINUTES = 15;

export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');

export function validatePasswordPolicy(pw: string): string | null {
  if (pw.length < 10) return 'La password deve avere almeno 10 caratteri';
  if (!/[a-z]/.test(pw) || !/[A-Z]/.test(pw) || !/\d/.test(pw)) return 'La password deve contenere maiuscole, minuscole e numeri';
  return null;
}

@Injectable()
export class AuthService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  async login(email: string, password: string, ip: string | null, userAgent: string | null) {
    const db = this.prisma.system;
    const user = await db.user.findUnique({ where: { email: email.trim().toLowerCase() } });
    const generic = new AppError('Email o password non corretti', HttpStatus.UNAUTHORIZED);
    if (!user || user.deletedAt || user.status !== 'active') {
      await bcrypt.compare(password, '$2a$12$abcdefghijklmnopqrstuuK5W2uS3m3s2W7s6E2HkF7mJ9h8f4a6'); // tempo costante
      throw generic;
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new AppError(`Account temporaneamente bloccato per troppi tentativi. Riprova dopo le ${user.lockedUntil.toLocaleTimeString('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit' })}.`, HttpStatus.TOO_MANY_REQUESTS);
    }
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      const failed = user.failedLogins + 1;
      await db.user.update({
        where: { id: user.id },
        data: { failedLogins: failed >= MAX_FAILED ? 0 : failed, lockedUntil: failed >= MAX_FAILED ? new Date(Date.now() + LOCK_MINUTES * 60000) : null },
      });
      await this.audit.logSystem({ tenantId: user.tenantId, userId: user.id, userEmail: user.email, ip, action: 'login_failed' });
      throw generic;
    }
    const token = randomBytes(32).toString('base64url');
    await db.session.create({
      data: { userId: user.id, tokenHash: hashToken(token), ip, userAgent: userAgent?.slice(0, 300), expiresAt: new Date(Date.now() + ABSOLUTE_TTL_MS), mfaPassed: !user.mfaEnabled },
    });
    await db.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() } });
    await this.audit.logSystem({ tenantId: user.tenantId, userId: user.id, userEmail: user.email, ip, action: 'login' });
    return { token, mfaRequired: user.mfaEnabled, mustChangePassword: user.mustChangePassword };
  }

  async resolveSession(token: string) {
    const db = this.prisma.system;
    const s = await db.session.findUnique({ where: { tokenHash: hashToken(token) }, include: { user: true } });
    if (!s) return null;
    const now = Date.now();
    if (s.expiresAt.getTime() < now || s.lastSeenAt.getTime() + IDLE_TTL_MS < now || s.user.status !== 'active' || s.user.deletedAt) {
      await db.session.delete({ where: { id: s.id } }).catch(() => undefined);
      return null;
    }
    if (now - s.lastSeenAt.getTime() > 60_000) await db.session.update({ where: { id: s.id }, data: { lastSeenAt: new Date() } });
    return s;
  }

  async logout(token: string) {
    const s = await this.prisma.system.session.findUnique({ where: { tokenHash: hashToken(token) }, include: { user: true } });
    if (!s) return;
    await this.prisma.system.session.delete({ where: { id: s.id } });
    await this.audit.logSystem({ tenantId: s.user.tenantId, userId: s.userId, userEmail: s.user.email, action: 'logout' });
  }

  async changePassword(userId: string, current: string, next: string, keepSessionId: string) {
    const db = this.prisma.system;
    const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await bcrypt.compare(current, user.passwordHash))) throw new AppError('La password attuale non è corretta');
    const err = validatePasswordPolicy(next);
    if (err) throw new AppError(err);
    if (await bcrypt.compare(next, user.passwordHash)) throw new AppError('La nuova password deve essere diversa da quella attuale');
    await db.user.update({ where: { id: userId }, data: { passwordHash: await bcrypt.hash(next, 12), mustChangePassword: false } });
    // Revoca tutte le altre sessioni
    await db.session.deleteMany({ where: { userId, id: { not: keepSessionId } } });
    await this.audit.logSystem({ tenantId: user.tenantId, userId, userEmail: user.email, action: 'password_change' });
  }

  async mfaSetup(userId: string) {
    const user = await this.prisma.system.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.mfaEnabled) throw new AppError("L'autenticazione a due fattori è già attiva");
    const secret = authenticator.generateSecret();
    await this.prisma.system.user.update({ where: { id: userId }, data: { mfaSecret: secret } });
    const otpauth = authenticator.keyuri(user.email, 'VELTRIS', secret);
    return { secret, qr: await QRCode.toDataURL(otpauth) };
  }

  async mfaEnable(userId: string, code: string) {
    const user = await this.prisma.system.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.mfaSecret || !authenticator.check(code.replace(/\s/g, ''), user.mfaSecret)) throw new AppError('Codice non valido');
    await this.prisma.system.user.update({ where: { id: userId }, data: { mfaEnabled: true } });
    await this.audit.logSystem({ tenantId: user.tenantId, userId, userEmail: user.email, action: 'mfa_enabled' });
  }

  async mfaVerify(sessionId: string, userId: string, code: string) {
    const user = await this.prisma.system.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.mfaSecret || !authenticator.check(code.replace(/\s/g, ''), user.mfaSecret)) {
      await this.audit.logSystem({ tenantId: user.tenantId, userId, userEmail: user.email, action: 'mfa_failed' });
      throw new AppError('Codice non valido');
    }
    await this.prisma.system.session.update({ where: { id: sessionId }, data: { mfaPassed: true } });
  }

  async mfaDisable(userId: string, password: string) {
    const user = await this.prisma.system.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await bcrypt.compare(password, user.passwordHash))) throw new AppError('Password non corretta');
    await this.prisma.system.user.update({ where: { id: userId }, data: { mfaEnabled: false, mfaSecret: null } });
    await this.audit.logSystem({ tenantId: user.tenantId, userId, userEmail: user.email, action: 'mfa_disabled' });
  }
}
