import express from 'express';
import {
  SPP_TARGET_MONTHS,
  type MonitoringStatusResponse,
  type SppTargetMonth,
} from '../src/types/adm.ts';
import { errorHandler } from './middleware/errorHandler.ts';
import {
  getAuthStatus,
  isEnvPasscodeConfigured,
  issueAdminToken,
  requireAdminAuth,
  setupInitialAdminPasscode,
  updateAdminPasscode,
  verifyAdminPasscode,
} from './services/authService.ts';
import { DEFAULT_APP_CONFIG, getAppConfig, updateAppConfig } from './services/configService.ts';
import { countPaidTargetMonths, isBeasiswaStudent } from './services/csvParser.ts';
import {
  isSentryConfigured,
  isTelegramConfigured,
  sendTelegramAlert,
} from './services/monitoring.ts';
import {
  getPortalContent,
  getStudentPortalProfile,
  importJsonDisiplin,
  resetPortalDataToEmptyDefault,
  updatePortalContent,
  updateStudentPortalProfile,
} from './services/portalService.ts';
import {
  clearSheetsCache,
  findStudentByBsi,
  getAdminStats,
  getAllStudents,
  getLastSyncedAt,
  isGoogleSheetsConfigured,
  updateStudentHer,
  updateStudentPayments,
} from './services/sheetsService.ts';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1.5mb' }));

  // Lightweight baseline response hardening headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  // Never cache private admin responses
  app.use('/api/admin', (_req, res, next) => {
    res.setHeader('Cache-Control', 'private, no-store');
    next();
  });

  // Lightweight in-memory rate limiter for admin login attempts
  const loginAttempts = new Map<string, { count: number; resetAt: number }>();
  const LOGIN_WINDOW_MS = 5 * 60_000;
  const MAX_LOGIN_ATTEMPTS = 15;

  const checkLoginRateLimit = (ip: string): boolean => {
    const now = Date.now();
    if (loginAttempts.size > 500) {
      for (const [k, v] of loginAttempts) {
        if (v.resetAt <= now) loginAttempts.delete(k);
      }
    }
    const entry = loginAttempts.get(ip);
    if (!entry || entry.resetAt <= now) {
      loginAttempts.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
      return true;
    }
    if (entry.count >= MAX_LOGIN_ATTEMPTS) {
      return false;
    }
    entry.count += 1;
    return true;
  };

  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      service: 'adm-2027',
      timestamp: new Date().toISOString(),
    });
  });

  // Public UI configuration (Read-Only)
  app.get('/api/config', (_req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'public, max-age=15, stale-while-revalidate=60');
      res.json(getAppConfig());
    } catch (err) {
      next(err);
    }
  });

  // Strictly Read-Only Walsan BSI search endpoint
  app.get('/api/walsan/search', async (req, res, next) => {
    try {
      const bsiRaw = typeof req.query.bsi === 'string' ? req.query.bsi.trim() : '';
      if (!bsiRaw || bsiRaw.replace(/\s+/g, '').length < 4) {
        res.status(400).json({
          error: 'Masukkan minimal 4 digit Nomor BSI untuk melakukan pencarian.',
        });
        return;
      }

      const student = await findStudentByBsi(bsiRaw);
      if (!student) {
        res.status(404).json({
          error: `Data santri dengan Nomor BSI "${bsiRaw}" tidak ditemukan.`,
        });
        return;
      }

      res.json({ student });
    } catch (err) {
      next(err);
    }
  });

  // Public Read-Only Portal Santri content & student academic/tahfidz summary
  app.get('/api/portal/content', (_req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'public, max-age=15, stale-while-revalidate=60');
      res.json(getPortalContent());
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/walsan/portal', async (req, res, next) => {
    try {
      const bsiRaw = typeof req.query.bsi === 'string' ? req.query.bsi.trim() : '';
      if (!bsiRaw || bsiRaw.replace(/\s+/g, '').length < 4) {
        res.status(400).json({ error: 'Nomor BSI tidak valid.' });
        return;
      }

      const student = await findStudentByBsi(bsiRaw);
      if (!student) {
        res.status(404).json({ error: 'Data santri tidak ditemukan.' });
        return;
      }

      res.json({
        profile: getStudentPortalProfile(student.bsi, student),
        content: getPortalContent(),
      });
    } catch (err) {
      next(err);
    }
  });

  // Explicitly block any write method under /api/walsan/*
  app.all('/api/walsan/*', (_req, res) => {
    res.status(403).json({
      error: 'Akses Walsan bersifat Read-Only secara mutlak.',
    });
  });

  // Admin auth status & login/bootstrap
  app.get('/api/admin/auth-status', (_req, res) => {
    res.json(getAuthStatus());
  });

  app.post('/api/admin/setup', (req, res) => {
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (passcode.length < 4) {
      res.status(400).json({ error: 'Password admin minimal 4 karakter.' });
      return;
    }

    const ok = setupInitialAdminPasscode(passcode);
    if (!ok) {
      res.status(409).json({
        error: 'Password admin sudah dikonfigurasi. Silakan login menggunakan password yang berlaku.',
      });
      return;
    }

    const token = issueAdminToken();
    res.status(201).json({ token });
  });

  app.post('/api/admin/login', (req, res) => {
    const status = getAuthStatus();
    if (status.needsSetup) {
      res.status(409).json({
        error: 'Password admin belum diatur. Selesaikan aktivasi awal terlebih dahulu.',
        needsSetup: true,
      });
      return;
    }

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkLoginRateLimit(clientIp)) {
      res.status(429).json({
        error: 'Terlalu banyak percobaan login. Silakan tunggu beberapa menit sebelum mencoba lagi.',
      });
      return;
    }

    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (!passcode || !verifyAdminPasscode(passcode)) {
      res.status(401).json({ error: 'Password admin tidak sesuai.' });
      return;
    }

    loginAttempts.delete(clientIp);
    const token = issueAdminToken();
    res.json({ token });
  });

  // Protected Admin routes
  app.get('/api/admin/students', requireAdminAuth, async (req, res, next) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
      const kelasFilter = typeof req.query.kelas === 'string' ? req.query.kelas.trim() : '';
      const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : 'all';

      const allStudents = await getAllStudents(false);
      const classes = Array.from(new Set(allStudents.map((s) => s.kelas).filter(Boolean))).sort();

      const filtered = allStudents.filter((student) => {
        if (kelasFilter && kelasFilter !== 'all' && student.kelas !== kelasFilter) {
          return false;
        }
        if (statusFilter === 'beasiswa' && !isBeasiswaStudent(student)) {
          return false;
        }
        if (
          statusFilter === 'lunas' &&
          (isBeasiswaStudent(student) || countPaidTargetMonths(student) < SPP_TARGET_MONTHS.length)
        ) {
          return false;
        }
        if (
          statusFilter === 'nunggak' &&
          (isBeasiswaStudent(student) || countPaidTargetMonths(student) === SPP_TARGET_MONTHS.length)
        ) {
          return false;
        }
        if (q) {
          const hay = `${student.bsi} ${student.nama} ${student.kelas} ${student.rekBsiva}`.toLowerCase();
          if (!hay.includes(q)) {
            return false;
          }
        }
        return true;
      });

      const stats = await getAdminStats();
      res.json({
        students: filtered,
        totalMatching: filtered.length,
        classes,
        stats,
      });
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/admin/students/:bsi/payments', requireAdminAuth, async (req, res, next) => {
    try {
      const bsi = typeof req.params.bsi === 'string' ? req.params.bsi : '';
      const rawUpdates = req.body?.payments;
      if (!rawUpdates || typeof rawUpdates !== 'object') {
        res.status(400).json({ error: 'Payload payments tidak valid.' });
        return;
      }

      const sanitizedUpdates: Partial<Record<SppTargetMonth, string>> = {};
      let hasAnyUpdate = false;

      for (const month of SPP_TARGET_MONTHS) {
        if (Object.prototype.hasOwnProperty.call(rawUpdates, month)) {
          const val = (rawUpdates as Record<string, unknown>)[month];
          if (typeof val !== 'string') {
            res.status(400).json({ error: `Nilai status bulan ${month} harus berupa teks.` });
            return;
          }
          sanitizedUpdates[month] = val.trim().slice(0, 60);
          hasAnyUpdate = true;
        }
      }

      if (!hasAnyUpdate) {
        res.status(400).json({ error: 'Minimal satu bulan (JAN–JUNI) harus disertakan.' });
        return;
      }

      const student = await updateStudentPayments(bsi, sanitizedUpdates);
      const stats = await getAdminStats();
      res.json({ student, stats });
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/admin/students/:bsi/her', requireAdminAuth, async (req, res, next) => {
    try {
      const bsi = typeof req.params.bsi === 'string' ? req.params.bsi : '';
      const body = req.body;
      if (!body || typeof body !== 'object') {
        res.status(400).json({ error: 'Payload pembaruan HER tidak valid.' });
        return;
      }

      const updates: { herKelas?: string; sudahHer?: string; herNaikKelas?: string } = {};
      let hasAny = false;

      for (const field of ['herKelas', 'sudahHer', 'herNaikKelas'] as const) {
        if (Object.prototype.hasOwnProperty.call(body, field)) {
          const val = (body as Record<string, unknown>)[field];
          if (typeof val !== 'string') {
            res.status(400).json({ error: `Nilai ${field} harus berupa teks.` });
            return;
          }
          updates[field] = val.trim().slice(0, 80);
          hasAny = true;
        }
      }

      if (!hasAny) {
        res.status(400).json({ error: 'Minimal satu kolom HER harus disertakan.' });
        return;
      }

      const student = await updateStudentHer(bsi, updates);
      const stats = await getAdminStats();
      res.json({ student, stats });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/admin/sync', requireAdminAuth, async (_req, res, next) => {
    try {
      clearSheetsCache();
      const students = await getAllStudents(true);
      const lastSyncedAt = await getLastSyncedAt();
      const stats = await getAdminStats();
      res.json({
        synced: true,
        totalStudents: students.length,
        lastSyncedAt,
        stats,
      });
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/admin/config', requireAdminAuth, (req, res, next) => {
    try {
      const body = req.body;
      if (!body || typeof body !== 'object') {
        res.status(400).json({ error: 'Konfigurasi tidak valid.' });
        return;
      }
      const config = updateAppConfig(body);
      res.json({ config });
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/admin/portal/content', requireAdminAuth, (req, res, next) => {
    try {
      const body = req.body;
      if (!body || typeof body !== 'object') {
        res.status(400).json({ error: 'Konten portal tidak valid.' });
        return;
      }
      const content = updatePortalContent(body);
      res.json({ content });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/admin/portal/student/:bsi', requireAdminAuth, async (req, res, next) => {
    try {
      const bsi = String(req.params.bsi || '').trim();
      const student = await findStudentByBsi(bsi);
      res.json({
        profile: getStudentPortalProfile(bsi, student ?? undefined),
      });
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/admin/portal/student/:bsi', requireAdminAuth, async (req, res, next) => {
    try {
      const bsi = String(req.params.bsi || '').trim();
      const body = req.body;
      if (!body || typeof body !== 'object') {
        res.status(400).json({ error: 'Data profil santri tidak valid.' });
        return;
      }
      const student = await findStudentByBsi(bsi);
      const profile = updateStudentPortalProfile(bsi, body, student ?? undefined);
      res.json({ profile });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/admin/portal/reset', requireAdminAuth, (_req, res, next) => {
    try {
      const { content } = resetPortalDataToEmptyDefault();
      const config = updateAppConfig({
        menuVisibility: DEFAULT_APP_CONFIG.menuVisibility,
      });
      res.json({ reset: true, content, config });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/admin/portal/import-disiplin', requireAdminAuth, async (req, res, next) => {
    try {
      const payload = req.body;
      if (!payload || (typeof payload !== 'object' && !Array.isArray(payload))) {
        res.status(400).json({ error: 'File JSON Disiplin tidak valid.' });
        return;
      }
      const students = await getAllStudents(false);
      const result = importJsonDisiplin(payload, students);
      if (result.error) {
        res.status(400).json({ error: result.error, summary: result.summary });
        return;
      }
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/admin/monitoring', requireAdminAuth, async (_req, res, next) => {
    try {
      const students = await getAllStudents(false);
      const lastSyncedAt = await getLastSyncedAt();
      const payload: MonitoringStatusResponse = {
        dataSource: isGoogleSheetsConfigured() ? 'google-sheets' : 'csv-cache',
        sheetsConfigured: isGoogleSheetsConfigured(),
        cacheTtlSeconds: 60,
        lastSyncedAt,
        totalStudents: students.length,
        sentryConfigured: isSentryConfigured(),
        telegramConfigured: isTelegramConfigured(),
      };
      res.json(payload);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/admin/monitoring/test', requireAdminAuth, async (_req, res, next) => {
    try {
      const telegramSent = await sendTelegramAlert(
        'Test Notifikasi Admin',
        'Pengujian jalur alert Telegram dari panel Admin adm 2027 berhasil.'
      );
      res.json({
        telegramSent,
        sentryConfigured: isSentryConfigured(),
        telegramConfigured: isTelegramConfigured(),
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/admin/change-password', requireAdminAuth, (req, res) => {
    if (isEnvPasscodeConfigured()) {
      res.status(400).json({
        error: 'Password dikelola melalui environment variable (ADMIN_PASSWORD_HASH).',
      });
      return;
    }

    const currentPasscode =
      typeof req.body?.currentPasscode === 'string' ? req.body.currentPasscode.trim() : '';
    const newPasscode = typeof req.body?.newPasscode === 'string' ? req.body.newPasscode.trim() : '';

    if (!verifyAdminPasscode(currentPasscode)) {
      res.status(401).json({ error: 'Password saat ini salah.' });
      return;
    }
    if (newPasscode.length < 4) {
      res.status(400).json({ error: 'Password baru minimal 4 karakter.' });
      return;
    }

    const updated = updateAdminPasscode(newPasscode);
    if (!updated) {
      res.status(500).json({ error: 'Gagal memperbarui password admin.' });
      return;
    }
    res.json({ updated: true });
  });

  app.use(errorHandler);
  return app;
}
