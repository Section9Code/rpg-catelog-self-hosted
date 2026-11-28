import { createHmac, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

/** Claims carried inside an admin token. */
interface TokenPayload {
  role: 'admin';
  exp: number;
}

/**
 * Signs a value with HMAC-SHA256 and returns it as base64url.
 */
function sign(value: string, secret: string): string {
  return createHmac('sha256', secret).update(value).digest('base64url');
}

/**
 * Compares two strings in constant time.
 */
export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Creates a signed admin token that expires after the given number of hours.
 */
export function createToken(secret: string, ttlHours: number, now = Date.now()): string {
  const payload: TokenPayload = { role: 'admin', exp: now + ttlHours * 3_600_000 };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${body}.${sign(body, secret)}`;
}

/**
 * Checks a token's signature and expiry. Returns true only for a valid, unexpired admin token.
 */
export function verifyToken(token: string, secret: string, now = Date.now()): boolean {
  const [body, signature] = token.split('.');
  if (!body || !signature || !safeEqual(signature, sign(body, secret))) {
    return false;
  }
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString()) as TokenPayload;
    return payload.role === 'admin' && typeof payload.exp === 'number' && payload.exp > now;
  } catch {
    return false;
  }
}

/**
 * Reads the bearer token from a request, if there is one.
 */
export function readBearer(req: Request): string | null {
  const header = req.headers.authorization ?? '';
  return header.startsWith('Bearer ') ? header.slice(7) : null;
}

/**
 * Returns true when the request carries a valid admin token.
 */
export function isAdmin(req: Request, secret: string): boolean {
  const token = readBearer(req);
  return token !== null && verifyToken(token, secret);
}

/**
 * Returns true for the admin, or for the read only MCP server presenting MCP_TOKEN.
 * Readers see what the admin sees but can never change anything: every write route uses requireAdmin.
 */
export function isReader(req: Request, secret: string, mcpToken: string): boolean {
  if (isAdmin(req, secret)) return true;
  const token = readBearer(req);
  return Boolean(mcpToken) && token !== null && safeEqual(token, mcpToken);
}

/** Claims of a short lived link to one library file. */
interface FileTokenPayload {
  role: 'file';
  item: string;
  exp: number;
}

/**
 * Creates a token that opens one library item's file and text for a few minutes, so the
 * PDF viewer, image tags and downloads can use plain URLs with range requests.
 * It is never accepted as an admin token.
 */
export function createFileToken(secret: string, itemId: string, ttlMinutes = 30, now = Date.now()): string {
  const payload: FileTokenPayload = { role: 'file', item: itemId, exp: now + ttlMinutes * 60_000 };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${body}.${sign(`file:${body}`, secret)}`;
}

/**
 * Checks a file token for one item.
 */
export function verifyFileToken(token: string, secret: string, itemId: string, now = Date.now()): boolean {
  const [body, signature] = token.split('.');
  if (!body || !signature || !safeEqual(signature, sign(`file:${body}`, secret))) return false;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString()) as FileTokenPayload;
    return payload.role === 'file' && payload.item === itemId && typeof payload.exp === 'number' && payload.exp > now;
  } catch {
    return false;
  }
}

/**
 * Express middleware that rejects requests without a valid admin token.
 */
export function requireAdmin(secret: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (isAdmin(req, secret)) {
      next();
      return;
    }
    res.status(401).json({ error: 'Admin login required' });
  };
}
