import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { NextFunction, Request, Response } from 'express';

function getDataDir(): string {
  if (process.env.ADM_DATA_DIR?.trim()) {
    return path.resolve(process.env.ADM_DATA_DIR.trim());
  }
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return path.join(os.tmpdir(), 'validator-spp-data');
  }
  return path.resolve(process.cwd(), 'data');
}

function getAuthFile(): string {
  return path.join(getDataDir(), 'admin-auth.json');
}

interface StoredAuth {
  passwordHash: string;
  updatedAt: string;
}

// Ephemeral fallback secret if ADMIN_SESSION_SECRET is not set in env
const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  return process.env.ADMIN_SESSION_SECRET?.trim() || EPHEMERAL_SESSION_SECRET;
}

export function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyScryptHash(passcode: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(passcode, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function readStoredAuth(): StoredAuth | null {
  try {
    const authFile = getAuthFile();
    if (!fs.existsSync(authFile)) return null;
    const raw = fs.readFileSync(authFile, 'utf-8');
    const parsed = JSON.parse(raw) as StoredAuth;
    if (typeof parsed.passwordHash === 'string' && parsed.passwordHash.includes(':')) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function writeStoredAuth(passwordHash: string): void {
  const dataDir = getDataDir();
  fs.mkdirSync(dataDir, { recursive: true });
  const payload: StoredAuth = {
    passwordHash,
    updatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(getAuthFile(), JSON.stringify(payload, null, 2), 'utf-8');
}

export function isEnvPasscodeConfigured(): boolean {
  return Boolean(process.env.ADMIN_PASSWORD_HASH?.trim() || process.env.ADMIN_PASSCODE?.trim());
}

export function getAuthStatus(): { needsSetup: boolean; envPasscodeActive: boolean } {
  const envActive = isEnvPasscodeConfigured();
  if (envActive) {
    return { needsSetup: false, envPasscodeActive: true };
  }
  const stored = readStoredAuth();
  return { needsSetup: stored === null, envPasscodeActive: false };
}

function timingSafeEqualString(aStr: string, bStr: string): boolean {
  const a = Buffer.from(aStr, 'utf-8');
  const b = Buffer.from(bStr, 'utf-8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function verifyAdminPasscode(passcode: string): boolean {
  const envHash = process.env.ADMIN_PASSWORD_HASH?.trim();
  if (envHash) {
    if (envHash.includes(':')) {
      return verifyScryptHash(passcode, envHash);
    }
    if (/^[0-9a-f]{64}$/i.test(envHash)) {
      const digest = crypto.createHash('sha256').update(passcode).digest('hex');
      return timingSafeEqualString(digest, envHash.toLowerCase());
    }
    return timingSafeEqualString(passcode, envHash);
  }

  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (envPass) {
    return timingSafeEqualString(passcode, envPass);
  }

  const stored = readStoredAuth();
  if (!stored) return false;
  return verifyScryptHash(passcode, stored.passwordHash);
}

export function setupInitialAdminPasscode(passcode: string): boolean {
  const status = getAuthStatus();
  if (!status.needsSetup) {
    return false;
  }
  const hash = hashPasscode(passcode);
  writeStoredAuth(hash);
  return true;
}

export function updateAdminPasscode(newPasscode: string): boolean {
  if (isEnvPasscodeConfigured()) {
    return false;
  }
  const hash = hashPasscode(newPasscode);
  writeStoredAuth(hash);
  return true;
}

export function issueAdminToken(): string {
  const payload = Buffer.from(
    JSON.stringify({
      role: 'admin',
      iat: Date.now(),
      exp: Date.now() + 1000 * 60 * 60 * 12, // 12 hours
      nonce: crypto.randomBytes(8).toString('hex'),
    })
  ).toString('base64url');

  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');

  return `${payload}.${sig}`;
}

export function verifyAdminToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  if (!payload || !sig) return false;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');

  const a = Buffer.from(sig, 'utf-8');
  const b = Buffer.from(expectedSig, 'utf-8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return false;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as {
      role?: string;
      exp?: number;
    };
    return decoded.role === 'admin' && typeof decoded.exp === 'number' && decoded.exp > Date.now();
  } catch {
    return false;
  }
}

export function requireAdminAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Akses ditolak. Silakan login sebagai Admin.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  if (!verifyAdminToken(token)) {
    res.status(401).json({ error: 'Sesi Admin tidak valid atau telah kedaluwarsa.' });
    return;
  }
  next();
}
