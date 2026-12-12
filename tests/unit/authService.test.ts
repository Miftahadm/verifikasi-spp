import crypto from 'crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { hashPasscode, verifyAdminPasscode } from '../../server/services/authService.ts';

describe('Admin Passcode Verification Unit Tests', () => {
  afterEach(() => {
    delete process.env.ADMIN_PASSWORD_HASH;
    delete process.env.ADMIN_PASSCODE;
  });

  it('verifies scrypt salt:hash stored in ADMIN_PASSWORD_HASH', () => {
    process.env.ADMIN_PASSWORD_HASH = hashPasscode('2011');
    expect(verifyAdminPasscode('2011')).toBe(true);
    expect(verifyAdminPasscode('0000')).toBe(false);
  });

  it('verifies SHA-256 hex digest stored in ADMIN_PASSWORD_HASH', () => {
    process.env.ADMIN_PASSWORD_HASH = crypto.createHash('sha256').update('2011').digest('hex');
    expect(verifyAdminPasscode('2011')).toBe(true);
    expect(verifyAdminPasscode('1234')).toBe(false);
  });

  it('verifies direct secret in ADMIN_PASSWORD_HASH or ADMIN_PASSCODE', () => {
    process.env.ADMIN_PASSWORD_HASH = '2011';
    expect(verifyAdminPasscode('2011')).toBe(true);
    expect(verifyAdminPasscode('9999')).toBe(false);

    delete process.env.ADMIN_PASSWORD_HASH;
    process.env.ADMIN_PASSCODE = '2011';
    expect(verifyAdminPasscode('2011')).toBe(true);
    expect(verifyAdminPasscode('9999')).toBe(false);
  });
});
