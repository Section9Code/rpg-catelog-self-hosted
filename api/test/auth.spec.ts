import { describe, expect, it } from 'vitest';
import { createToken, safeEqual, verifyToken } from '../src/lib/auth.js';

describe('tokens', () => {
  const secret = 'secret';

  it('verifies a token it created', () => {
    expect(verifyToken(createToken(secret, 1), secret)).toBe(true);
  });

  it('rejects a token signed with another secret', () => {
    expect(verifyToken(createToken('other', 1), secret)).toBe(false);
  });

  it('rejects an expired token', () => {
    const token = createToken(secret, 1, Date.now() - 2 * 3_600_000);
    expect(verifyToken(token, secret)).toBe(false);
  });

  it('rejects a token whose body was changed', () => {
    const [, signature] = createToken(secret, 1).split('.');
    const forged = Buffer.from(JSON.stringify({ role: 'admin', exp: Date.now() + 1e9 })).toString('base64url');
    expect(verifyToken(`${forged}.${signature}`, secret)).toBe(false);
  });

  it('rejects malformed tokens', () => {
    for (const bad of ['', 'abc', 'a.b.c', '.']) expect(verifyToken(bad, secret)).toBe(false);
  });
});

describe('safeEqual', () => {
  it('compares strings of any length', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
  });
});
