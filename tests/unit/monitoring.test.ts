import crypto from 'crypto';
import { afterEach, describe, expect, it } from 'vitest';
import {
  initServerMonitoring,
  isSentryConfigured,
  isValidSentryDsn,
} from '../../server/services/monitoring.ts';
import {
  isGoogleSheetsConfigured,
  normalizePrivateKey,
} from '../../server/services/sheetsService.ts';

describe('Monitoring & Sentry DSN Validation', () => {
  afterEach(() => {
    delete process.env.SENTRY_DSN;
    delete process.env.GOOGLE_SHEETS_ID;
    delete process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
    delete process.env.GOOGLE_PRIVATE_KEY;
  });

  it('rejects malformed Sentry DSNs like "2011" without throwing', () => {
    expect(isValidSentryDsn('2011')).toBe(false);
    expect(isValidSentryDsn('')).toBe(false);
    expect(isValidSentryDsn('https://example.com/123')).toBe(false);
    expect(isValidSentryDsn('https://abc123@o12345.ingest.sentry.io/67890')).toBe(true);

    process.env.SENTRY_DSN = '2011';
    expect(() => initServerMonitoring()).not.toThrow();
    expect(isSentryConfigured()).toBe(false);
  });

  it('rejects malformed GOOGLE_PRIVATE_KEY values and normalizes valid PEMs', () => {
    expect(normalizePrivateKey('2011')).toBeNull();
    expect(normalizePrivateKey('-----BEGIN PRIVATE KEY-----\ninvalid\n-----END PRIVATE KEY-----')).toBeNull();

    const { privateKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      publicKeyEncoding: { type: 'spki', format: 'pem' },
    });

    const escaped = `"${privateKey.replace(/\n/g, '\\n')}"`;
    expect(normalizePrivateKey(escaped)).toBe(privateKey.trim());
    expect(normalizePrivateKey(JSON.stringify({ private_key: privateKey }))).toBe(privateKey.trim());

    process.env.GOOGLE_SHEETS_ID = 'sheet-123';
    process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL = 'bot@example.iam.gserviceaccount.com';
    process.env.GOOGLE_PRIVATE_KEY = '2011';
    expect(isGoogleSheetsConfigured()).toBe(false);

    process.env.GOOGLE_PRIVATE_KEY = escaped;
    expect(isGoogleSheetsConfigured()).toBe(true);
  });
});

