import crypto from 'node:crypto';
import { config } from '../config.js';
import { signSessionToken, verifySessionToken } from '../utils/crypto.js';

export const SESSION_COOKIE_NAME = 'tsq_admin_session';

export function verifyAdminPassword(password) {
  if (!config.adminPassword || !password || typeof password !== 'string') {
    return false;
  }
  const a = crypto.createHash('sha256').update(password).digest();
  const b = crypto.createHash('sha256').update(config.adminPassword).digest();
  return crypto.timingSafeEqual(a, b);
}

export function createAdminSession() {
  const expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000; // 7 days
  return {
    token: signSessionToken({ role: 'admin', exp: expiresAt }),
    expiresAt,
  };
}

export function getAdminSession(req) {
  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME];
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const token = cookieToken || bearerToken;
  if (!token) return null;
  return verifySessionToken(token);
}

export function requireAdmin(req, res, next) {
  const session = getAdminSession(req);
  if (!session || session.role !== 'admin') {
    return res.status(401).json({ error: 'Authentication required. Please log in to the dashboard.' });
  }
  req.admin = session;
  return next();
}

