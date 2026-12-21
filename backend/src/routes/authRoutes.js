import { Router } from 'express';
import {
  createAdminSession,
  getAdminSession,
  SESSION_COOKIE_NAME,
  verifyAdminPassword,
} from '../middleware/auth.js';
import { config } from '../config.js';

const router = Router();

router.post('/login', (req, res) => {
  const { password } = req.body || {};
  if (!config.adminPassword) {
    return res.status(500).json({ error: 'ADMIN_PASSWORD is not configured on the server.' });
  }
  if (!verifyAdminPassword(password)) {
    return res.status(401).json({ error: 'Invalid password.' });
  }

  const { token, expiresAt } = createAdminSession();
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.nodeEnv === 'production',
    maxAge: expiresAt - Date.now(),
    path: '/',
  });

  return res.json({ authenticated: true, expiresAt });
});

router.post('/logout', (req, res) => {
  res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
  return res.json({ authenticated: false });
});

router.get('/me', (req, res) => {
  const session = getAdminSession(req);
  return res.json({
    authenticated: Boolean(session),
    passwordConfigured: Boolean(config.adminPassword),
  });
});

export default router;

