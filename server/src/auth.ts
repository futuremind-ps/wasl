import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { Db } from './db.js';

const SECRET = process.env.JWT_SECRET || 'wasl-dev-secret-change-me';

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const candidate = scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}

function b64url(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

export function signToken(userId: number): string {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = b64url(JSON.stringify({ sub: userId, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 7 * 86400 }));
  const sig = createHmac('sha256', SECRET).update(`${header}.${payload}`).digest('base64url');
  return `${header}.${payload}.${sig}`;
}

export function verifyToken(token: string): number | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, payload, sig] = parts;
  const expected = createHmac('sha256', SECRET).update(`${header}.${payload}`).digest('base64url');
  if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString()) as { sub: number; exp: number };
    if (data.exp < Math.floor(Date.now() / 1000)) return null;
    return data.sub;
  } catch { return null; }
}

export interface AuthedRequest extends Request {
  userId?: number;
  companyId?: number;
  userName?: string;
}

export function requireAuth(db: Db) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const userId = token ? verifyToken(token) : null;
    if (!userId) { res.status(401).json({ error: 'غير مصرّح — سجّل الدخول أولاً' }); return; }
    const row = db.prepare(
      'SELECT u.name AS name, c.id AS company_id FROM users u LEFT JOIN companies c ON c.owner_id = u.id WHERE u.id = ?',
    ).get(userId) as { name: string; company_id: number | null } | undefined;
    if (!row || row.company_id == null) { res.status(401).json({ error: 'الحساب غير موجود' }); return; }
    req.userId = userId;
    req.companyId = row.company_id;
    req.userName = row.name;
    next();
  };
}
