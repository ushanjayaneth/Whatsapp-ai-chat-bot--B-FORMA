import { describe, expect, it } from 'vitest';
import {
  RECOVERY_CODE_PATTERN,
  base32Decode,
  base32Encode,
  generateRecoveryCodes,
  generateTotpSecret,
  otpauthUrl,
  timeStep,
  totpAt,
  verifyTotp,
} from '../../src/auth/totp';

// RFC 6238 appendix B, SHA-1: the shared secret is the ASCII string "12345678901234567890".
const RFC_SECRET = base32Encode(Buffer.from('12345678901234567890'));

describe('TOTP (RFC 6238)', () => {
  it('encodes the RFC secret as the well-known base32 string', () => {
    expect(RFC_SECRET).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  });

  it.each([
    [59, '94287082'],
    [1111111109, '07081804'],
    [1111111111, '14050471'],
    [1234567890, '89005924'],
    [2000000000, '69279037'],
    [20000000000, '65353130'],
  ])('matches the RFC test vector at T=%i', (seconds, expected) => {
    expect(totpAt(RFC_SECRET, seconds * 1000, 8)).toBe(expected);
    // The 6-digit code is the last six digits of the same value.
    expect(totpAt(RFC_SECRET, seconds * 1000, 6)).toBe(expected.slice(-6));
  });

  it('round-trips base32', () => {
    const bytes = Buffer.from([0, 1, 2, 250, 251, 252, 253, 254, 255, 7, 8, 9]);
    expect(base32Decode(base32Encode(bytes)).equals(bytes)).toBe(true);
    expect(() => base32Decode('not*base32')).toThrow();
  });

  it('accepts the current step and one step of drift either way, nothing further', () => {
    const now = 1_700_000_000_000;
    const step = timeStep(now);
    expect(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, now), now)).toBe(step);
    expect(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, now - 30_000), now)).toBe(step - 1);
    expect(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, now + 30_000), now)).toBe(step + 1);
    expect(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, now - 90_000), now)).toBeNull();
    expect(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, now + 90_000), now)).toBeNull();
  });

  it('rejects malformed codes', () => {
    const now = Date.now();
    for (const bad of ['', '12345', '1234567', 'abcdef', '12 456', '１２３４５６']) expect(verifyTotp(RFC_SECRET, bad, now)).toBeNull();
  });

  it('generates 160-bit secrets that differ every time', () => {
    const a = generateTotpSecret();
    const b = generateTotpSecret();
    expect(a).not.toBe(b);
    expect(base32Decode(a)).toHaveLength(20);
  });

  it('builds an otpauth URL authenticator apps understand', () => {
    const url = new URL(otpauthUrl({ issuer: 'FORMA AI Sales', account: 'owner@shop.lk', secret: RFC_SECRET }));
    expect(url.protocol).toBe('otpauth:');
    expect(url.hostname).toBe('totp');
    expect(decodeURIComponent(url.pathname)).toBe('/FORMA AI Sales:owner@shop.lk');
    expect(url.searchParams.get('secret')).toBe(RFC_SECRET);
    expect(url.searchParams.get('issuer')).toBe('FORMA AI Sales');
    expect(url.searchParams.get('digits')).toBe('6');
    expect(url.searchParams.get('period')).toBe('30');
  });

  it('generates ten distinct recovery codes in the expected shape', () => {
    const codes = generateRecoveryCodes();
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    for (const code of codes) expect(code).toMatch(RECOVERY_CODE_PATTERN);
  });
});
