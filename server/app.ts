import express from 'express';
import {
  SPP_TARGET_MONTHS,
  type MonitoringStatusResponse,
  type SecurityEventRecord,
  type SecurityEventType,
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
import { buildLaporanTerkini } from './services/laporanService.ts';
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
import {
  createManualTransaksi,
  deleteManualTransaksi,
  setManualSaldoBsiFallback,
  updateManualTransaksi,
} from './services/transaksiTerbaruService.ts';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (process.env.NODE_ENV === 'production' || process.env.TRUST_PROXY === 'true') {
    app.set('trust proxy', 1);
  }
  app.use(express.json({ limit: '1.5mb' }));

  // Lightweight baseline response hardening headers (avoid X-Frame-Options for iframe preview)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    res.setHeader(
      'Content-Security-Policy',
      "base-uri 'self'; object-src 'none'; form-action 'self';"
    );
    next();
  });

  // Never cache private admin responses
  app.use('/api/admin', (_req, res, next) => {
    res.setHeader('Cache-Control', 'private, no-store');
    next();
  });

  // Bounded in-memory security event log (never records passcodes or tokens)
  const MAX_SECURITY_EVENTS = 50;
  const ONE_DAY_MS = 24 * 60 * 60_000;
  const securityEvents: SecurityEventRecord[] = [];
  let securityEventSeq = 1;

  const maskIp = (ip: string): string => {
    const clean = (ip || 'unknown').replace(/^::ffff:/, '').trim();
    if (clean.includes('.')) {
      const parts = clean.split('.');
      if (parts.length === 4) {
        return `${parts[0]}.${parts[1]}.${parts[2]}.*`;
      }
    }
    if (clean.includes(':')) {
      const parts = clean.split(':').filter(Boolean);
      return `${parts.slice(0, 3).join(':')}:*`;
    }
    return clean.slice(0, 24);
  };

  const recordSecurityEvent = (
    type: SecurityEventType,
    ip: string,
    detail: string
  ) => {
    const record: SecurityEventRecord = {
      id: `sec-${securityEventSeq++}`,
      type,
      source: maskIp(ip),
      detail,
      timestamp: new Date().toISOString(),
    };
    securityEvents.unshift(record);
    if (securityEvents.length > MAX_SECURITY_EVENTS) {
      securityEvents.length = MAX_SECURITY_EVENTS;
    }
    if (type !== 'login_success') {
      console.warn(`[security] ${type} (${record.source}): ${detail}`);
    }
  };

  const getSecuritySummary = () => {
    const cutoff = Date.now() - ONE_DAY_MS;
    let failedLoginCount24h = 0;
    let csrfBlockedCount24h = 0;
    for (const ev of securityEvents) {
      const ts = Date.parse(ev.timestamp);
      if (Number.isFinite(ts) && ts >= cutoff) {
        if (ev.type === 'login_failed' || ev.type === 'login_locked') {
          failedLoginCount24h += 1;
        }
        if (ev.type === 'csrf_blocked') {
          csrfBlockedCount24h += 1;
        }
      }
    }
    const now = Date.now();
    let lockedIpsCount = 0;
    for (const entry of loginAttempts.values()) {
      if (entry.lockedUntil > now) lockedIpsCount += 1;
    }
    return {
      failedLoginCount24h,
      lockedIpsCount,
      csrfBlockedCount24h,
      recentSecurityEvents: securityEvents.slice(0, 10),
    };
  };

  // Cross-origin CSRF guard on state-changing /api/* requests
  const extractHostname = (value: string): string | null => {
    try {
      const parsed = new URL(value);
      return parsed.hostname.toLowerCase();
    } catch {
      return null;
    }
  };

  const getAllowedRequestHosts = (req: express.Request): Set<string> => {
    const hosts = new Set<string>();
    const forwardedHost = req.headers['x-forwarded-host'];
    const rawForwarded = Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost;
    if (typeof rawForwarded === 'string') {
      for (const h of rawForwarded.split(',')) {
        const clean = h.trim().split(':')[0]?.toLowerCase();
        if (clean) hosts.add(clean);
      }
    }
    const hostHeader = req.headers.host;
    if (typeof hostHeader === 'string') {
      const clean = hostHeader.trim().split(':')[0]?.toLowerCase();
      if (clean) hosts.add(clean);
    }
    const appUrl = process.env.APP_URL;
    if (typeof appUrl === 'string' && appUrl.trim()) {
      const envHost = extractHostname(appUrl.trim());
      if (envHost) hosts.add(envHost);
    }
    return hosts;
  };

  app.use('/api', (req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
      next();
      return;
    }
    const originHeader = req.headers.origin;
    const refererHeader = req.headers.referer;
    const checkHeader =
      typeof originHeader === 'string' && originHeader.trim()
        ? originHeader.trim()
        : typeof refererHeader === 'string' && refererHeader.trim()
          ? refererHeader.trim()
          : '';
    if (!checkHeader) {
      next();
      return;
    }
    const sourceHost = extractHostname(checkHeader);
    const allowedHosts = getAllowedRequestHosts(req);
    if (!sourceHost || (allowedHosts.size > 0 && !allowedHosts.has(sourceHost))) {
      const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
      recordSecurityEvent(
        'csrf_blocked',
        clientIp,
        `Permintaan lintas-asal ditolak (${req.method} ${req.path})`
      );
      res.status(403).json({
        error: 'Permintaan lintas-asal tidak diizinkan demi keamanan aplikasi.',
      });
      return;
    }
    next();
  });

  // Strict admin login lockout: maximum 2 failed attempts per IP
  const ADMIN_LOCKOUT_MESSAGE = "Mohon ma'af, ini hanya untuk Admin. Terima kasih";
  const MAX_FAILED_LOGIN_ATTEMPTS = 2;
  const LOGIN_LOCKOUT_MS = 10 * 60_000;
  const MAX_TRACKED_IPS = 2000;
  const loginAttempts = new Map<string, { failures: number; lockedUntil: number; resetAt: number }>();

  const pruneMap = <T extends { resetAt: number }>(map: Map<string, T>, now: number) => {
    if (map.size > MAX_TRACKED_IPS) {
      for (const [k, v] of map) {
        if (v.resetAt <= now) map.delete(k);
      }
      if (map.size > MAX_TRACKED_IPS) {
        const overflow = map.size - MAX_TRACKED_IPS;
        let removed = 0;
        for (const k of map.keys()) {
          map.delete(k);
          removed += 1;
          if (removed >= overflow) break;
        }
      }
    }
  };

  const getLoginLockState = (ip: string) => {
    const now = Date.now();
    const entry = loginAttempts.get(ip);
    if (!entry || entry.resetAt <= now) {
      if (entry) loginAttempts.delete(ip);
      return { locked: false, retryAfterSeconds: 0, remainingAttempts: MAX_FAILED_LOGIN_ATTEMPTS };
    }
    if (entry.lockedUntil > now) {
      return {
        locked: true,
        retryAfterSeconds: Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000)),
        remainingAttempts: 0,
      };
    }
    return {
      locked: false,
      retryAfterSeconds: 0,
      remainingAttempts: Math.max(0, MAX_FAILED_LOGIN_ATTEMPTS - entry.failures),
    };
  };

  const recordFailedLogin = (ip: string) => {
    const now = Date.now();
    pruneMap(loginAttempts, now);
    const existing = loginAttempts.get(ip);
    const baseFailures = existing && existing.resetAt > now ? existing.failures : 0;
    const failures = baseFailures + 1;
    const isNowLocked = failures >= MAX_FAILED_LOGIN_ATTEMPTS;
    const lockedUntil = isNowLocked ? now + LOGIN_LOCKOUT_MS : 0;
    loginAttempts.set(ip, {
      failures,
      lockedUntil,
      resetAt: now + LOGIN_LOCKOUT_MS,
    });
    return {
      locked: isNowLocked,
      retryAfterSeconds: isNowLocked ? Math.ceil(LOGIN_LOCKOUT_MS / 1000) : 0,
      remainingAttempts: Math.max(0, MAX_FAILED_LOGIN_ATTEMPTS - failures),
    };
  };

  // Lightweight rate limiter for public Walsan lookups & admin password changes
  const walsanBuckets = new Map<string, { count: number; resetAt: number }>();
  const WALSAN_WINDOW_MS = 60_000;
  const MAX_WALSAN_PER_WINDOW = 60;
  const checkWalsanRateLimit = (ip: string): boolean => {
    const now = Date.now();
    pruneMap(walsanBuckets, now);
    const entry = walsanBuckets.get(ip);
    if (!entry || entry.resetAt <= now) {
      walsanBuckets.set(ip, { count: 1, resetAt: now + WALSAN_WINDOW_MS });
      return true;
    }
    if (entry.count >= MAX_WALSAN_PER_WINDOW) {
      return false;
    }
    entry.count += 1;
    return true;
  };

  const passwordChangeFailures = new Map<string, { failures: number; resetAt: number }>();

  // Global per-IP API rate limiter (excludes lightweight /api/health)
  const apiBuckets = new Map<string, { count: number; resetAt: number }>();
  const API_WINDOW_MS = 60_000;
  const MAX_API_PER_WINDOW = 120;
  const checkApiRateLimit = (ip: string): boolean => {
    const now = Date.now();
    pruneMap(apiBuckets, now);
    const entry = apiBuckets.get(ip);
    if (!entry || entry.resetAt <= now) {
      apiBuckets.set(ip, { count: 1, resetAt: now + API_WINDOW_MS });
      return true;
    }
    if (entry.count >= MAX_API_PER_WINDOW) {
      return false;
    }
    entry.count += 1;
    return true;
  };

  app.use('/api', (req, res, next) => {
    if (req.path === '/health') {
      next();
      return;
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkApiRateLimit(clientIp)) {
      res.setHeader('Retry-After', '60');
      res.status(429).json({
        error: 'Terlalu banyak permintaan dalam waktu singkat. Silakan tunggu sebentar.',
      });
      return;
    }
    next();
  });

  const setupBuckets = new Map<string, { count: number; resetAt: number }>();
  const isSetupRateLimited = (ip: string): boolean => {
    const now = Date.now();
    pruneMap(setupBuckets, now);
    const entry = setupBuckets.get(ip);
    if (!entry || entry.resetAt <= now) {
      setupBuckets.set(ip, { count: 1, resetAt: now + LOGIN_LOCKOUT_MS });
      return false;
    }
    if (entry.count >= 10) return true;
    entry.count += 1;
    return false;
  };

  const isValidBsiParam = (raw: string): boolean => {
    const clean = raw.trim().replace(/\s+/g, '');
    if (clean.length < 4 || clean.length > 40) return false;
    if (clean === '__proto__' || clean === 'constructor' || clean === 'prototype') return false;
    return /^[a-zA-Z0-9._-]+$/.test(clean);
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
      const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
      if (!checkWalsanRateLimit(clientIp)) {
        res.status(429).json({
          error: 'Terlalu banyak permintaan pencarian. Silakan tunggu sebentar.',
        });
        return;
      }

      const bsiRaw = typeof req.query.bsi === 'string' ? req.query.bsi.trim() : '';
      if (!bsiRaw || bsiRaw.replace(/\s+/g, '').length < 4 || bsiRaw.length > 40) {
        res.status(400).json({
          error: 'Masukkan 4–40 karakter Nomor BSI yang valid untuk melakukan pencarian.',
        });
        return;
      }

      const student = await findStudentByBsi(bsiRaw);
      if (!student) {
        res.status(404).json({
          error: 'Data santri dengan Nomor BSI tersebut tidak ditemukan.',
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
      const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
      if (!checkWalsanRateLimit(clientIp)) {
        res.status(429).json({
          error: 'Terlalu banyak permintaan. Silakan tunggu sebentar.',
        });
        return;
      }

      const bsiRaw = typeof req.query.bsi === 'string' ? req.query.bsi.trim() : '';
      if (!bsiRaw || bsiRaw.replace(/\s+/g, '').length < 4 || bsiRaw.length > 40) {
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
  app.get('/api/admin/auth-status', (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const lock = getLoginLockState(clientIp);
    res.json({
      ...getAuthStatus(),
      loginLocked: lock.locked,
      remainingAttempts: lock.remainingAttempts,
      retryAfterSeconds: lock.retryAfterSeconds,
      ...(lock.locked ? { lockoutMessage: ADMIN_LOCKOUT_MESSAGE } : {}),
    });
  });

  app.post('/api/admin/setup', (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (isSetupRateLimited(clientIp)) {
      res.status(429).json({ error: 'Terlalu banyak percobaan aktivasi. Silakan tunggu beberapa menit.' });
      return;
    }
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
    const lockState = getLoginLockState(clientIp);
    if (lockState.locked) {
      res.setHeader('Retry-After', String(lockState.retryAfterSeconds));
      res.status(429).json({
        error: ADMIN_LOCKOUT_MESSAGE,
        locked: true,
        remainingAttempts: 0,
        retryAfterSeconds: lockState.retryAfterSeconds,
      });
      return;
    }

    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (!passcode || !verifyAdminPasscode(passcode)) {
      const nextState = recordFailedLogin(clientIp);
      if (nextState.locked) {
        recordSecurityEvent(
          'login_locked',
          clientIp,
          'Login Admin dikunci 10 menit setelah 2 percobaan gagal'
        );
        void sendTelegramAlert(
          'Peringatan Keamanan: Login Admin Dikunci',
          `Terdeteksi 2 kali percobaan login Admin gagal dari ${maskIp(clientIp)}. Akses dikunci selama 10 menit.`
        );
        res.setHeader('Retry-After', String(nextState.retryAfterSeconds));
        res.status(429).json({
          error: ADMIN_LOCKOUT_MESSAGE,
          locked: true,
          remainingAttempts: 0,
          retryAfterSeconds: nextState.retryAfterSeconds,
        });
        return;
      }
      recordSecurityEvent(
        'login_failed',
        clientIp,
        `Percobaan login Admin gagal (sisa ${nextState.remainingAttempts} kali)`
      );
      res.status(401).json({
        error: `Password admin tidak sesuai. Sisa percobaan: ${nextState.remainingAttempts} kali.`,
        locked: false,
        remainingAttempts: nextState.remainingAttempts,
      });
      return;
    }

    loginAttempts.delete(clientIp);
    recordSecurityEvent('login_success', clientIp, 'Login Admin berhasil');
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
      const bsi = String(req.params.bsi || '').trim();
      if (!isValidBsiParam(bsi)) {
        res.status(400).json({ error: 'Nomor BSI tidak valid.' });
        return;
      }
      const payments = req.body?.payments;
      if (!payments || typeof payments !== 'object' || Array.isArray(payments)) {
        res.status(400).json({ error: 'Data pembayaran SPP tidak valid.' });
        return;
      }
      const student = await updateStudentPayments(bsi, payments);
      const stats = await getAdminStats();
      res.json({
        student,
        stats,
        syncedTo: isGoogleSheetsConfigured() ? 'google-sheets' : 'local-cache',
      });
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/admin/students/:bsi/her', requireAdminAuth, async (req, res, next) => {
    try {
      const bsi = String(req.params.bsi || '').trim();
      if (!isValidBsiParam(bsi)) {
        res.status(400).json({ error: 'Nomor BSI tidak valid.' });
        return;
      }
      const body = req.body;
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        res.status(400).json({ error: 'Data HER Semester tidak valid.' });
        return;
      }
      const student = await updateStudentHer(bsi, {
        herKelas: typeof body.herKelas === 'string' ? body.herKelas : undefined,
        sudahHer: typeof body.sudahHer === 'string' ? body.sudahHer : undefined,
        herNaikKelas: typeof body.herNaikKelas === 'string' ? body.herNaikKelas : undefined,
      });
      const stats = await getAdminStats();
      res.json({
        student,
        stats,
        syncedTo: isGoogleSheetsConfigured() ? 'google-sheets' : 'local-cache',
      });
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

  app.get('/api/admin/laporan-terkini', requireAdminAuth, async (req, res, next) => {
    try {
      const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
      const report = await buildLaporanTerkini(forceRefresh);
      res.json(report);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/admin/laporan-terkini/transaksi', requireAdminAuth, (req, res) => {
    const result = createManualTransaksi(req.body ?? {});
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ item: result.item });
  });

  app.put('/api/admin/laporan-terkini/transaksi/:id', requireAdminAuth, (req, res) => {
    const result = updateManualTransaksi(String(req.params.id || ''), req.body ?? {});
    if (!result.ok) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }
    res.json({ item: result.item });
  });

  app.delete('/api/admin/laporan-terkini/transaksi/:id', requireAdminAuth, (req, res) => {
    const result = deleteManualTransaksi(String(req.params.id || ''));
    if (!result.ok) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }
    res.json({ deleted: true });
  });

  app.put('/api/admin/laporan-terkini/saldo-bsi', requireAdminAuth, (req, res) => {
    const result = setManualSaldoBsiFallback(req.body?.amountRp, req.body?.note);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ saldoBsiFallback: result.saldoBsiFallback });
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
      if (!isValidBsiParam(bsi)) {
        res.status(400).json({ error: 'Nomor BSI tidak valid.' });
        return;
      }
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
      if (!isValidBsiParam(bsi)) {
        res.status(400).json({ error: 'Nomor BSI tidak valid.' });
        return;
      }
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
      const listCandidate = Array.isArray(payload)
        ? payload
        : payload.students ?? payload.data ?? payload.records ?? payload.santri;
      if (Array.isArray(listCandidate) && listCandidate.length > 2000) {
        res.status(400).json({
          error: 'Jumlah data dalam file JSON Disiplin melebihi batas maksimal (2.000 entri per unggahan).',
        });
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
      const securitySummary = getSecuritySummary();
      const payload: MonitoringStatusResponse = {
        dataSource: isGoogleSheetsConfigured() ? 'google-sheets' : 'csv-cache',
        sheetsConfigured: isGoogleSheetsConfigured(),
        cacheTtlSeconds: 60,
        lastSyncedAt,
        totalStudents: students.length,
        sentryConfigured: isSentryConfigured(),
        telegramConfigured: isTelegramConfigured(),
        ...securitySummary,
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

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    pruneMap(passwordChangeFailures, now);
    const pwEntry = passwordChangeFailures.get(clientIp);
    if (pwEntry && pwEntry.resetAt > now && pwEntry.failures >= 5) {
      res.status(429).json({
        error: 'Terlalu banyak percobaan ubah password. Silakan tunggu beberapa menit.',
      });
      return;
    }

    const currentPasscode =
      typeof req.body?.currentPasscode === 'string' ? req.body.currentPasscode.trim() : '';
    const newPasscode = typeof req.body?.newPasscode === 'string' ? req.body.newPasscode.trim() : '';

    if (!verifyAdminPasscode(currentPasscode)) {
      const nextFailures = pwEntry && pwEntry.resetAt > now ? pwEntry.failures + 1 : 1;
      passwordChangeFailures.set(clientIp, { failures: nextFailures, resetAt: now + LOGIN_LOCKOUT_MS });
      recordSecurityEvent(
        'pw_change_failed',
        clientIp,
        `Gagal verifikasi password saat ubah password (${nextFailures}x)`
      );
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
    passwordChangeFailures.delete(clientIp);
    res.json({ updated: true });
  });

  app.use(errorHandler);
  return app;
}
