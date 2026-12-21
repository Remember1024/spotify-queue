import { Router } from 'express';
import { getAllSettings, getDb, updateSettings } from '../database/db.js';
import { requireAdmin } from '../middleware/auth.js';
import { addSseClient, broadcastEvent } from '../services/events.js';
import { getPendingQueue } from '../services/queueService.js';
import { getSpotifyStatus } from '../services/spotifyService.js';

const router = Router();

router.get('/health', async (req, res) => {
  let dbOk = false;
  try {
    const db = getDb();
    db.prepare('SELECT 1 AS ok').get();
    dbOk = true;
  } catch {
    dbOk = false;
  }

  const settings = getAllSettings();
  let spotifyStatus = { configured: false, connected: false, apiReachable: false };
  try {
    spotifyStatus = await getSpotifyStatus();
  } catch {
    // keep fallback
  }

  return res.json({
    status: dbOk ? 'ok' : 'degraded',
    timestamp: Date.now(),
    uptimeSeconds: Math.floor(process.uptime()),
    database: { status: dbOk ? 'connected' : 'error' },
    spotify: {
      configured: spotifyStatus.configured,
      connected: spotifyStatus.connected,
      apiReachable: Boolean(spotifyStatus.apiReachable),
      activeDevice: spotifyStatus.activeDevice?.name || null,
      lastError: spotifyStatus.lastError || null,
    },
    fossabot: {
      enabled: Boolean(settings.fossabot_enabled),
      lastEventAt: settings.last_fossabot_event_at || null,
    },
  });
});

router.get('/settings', requireAdmin, (req, res) => {
  return res.json({ settings: getAllSettings() });
});

router.put('/settings', requireAdmin, (req, res) => {
  const body = req.body || {};
  const allowed = {};

  if (typeof body.requests_enabled === 'boolean') allowed.requests_enabled = body.requests_enabled;
  if (typeof body.prevent_duplicates === 'boolean') allowed.prevent_duplicates = body.prevent_duplicates;
  if (typeof body.mod_bypass_limits === 'boolean') allowed.mod_bypass_limits = body.mod_bypass_limits;
  if (typeof body.allow_explicit === 'boolean') allowed.allow_explicit = body.allow_explicit;
  if (typeof body.overlay_show_next === 'boolean') allowed.overlay_show_next = body.overlay_show_next;
  if (typeof body.fossabot_enabled === 'boolean') allowed.fossabot_enabled = body.fossabot_enabled;

  if (body.max_requests_per_user !== undefined) {
    allowed.max_requests_per_user = Math.min(Math.max(1, Number.parseInt(body.max_requests_per_user, 10) || 1), 20);
  }
  if (body.user_cooldown_seconds !== undefined) {
    allowed.user_cooldown_seconds = Math.min(Math.max(0, Number.parseInt(body.user_cooldown_seconds, 10) || 0), 3600);
  }
  if (body.max_pending_requests !== undefined) {
    allowed.max_pending_requests = Math.min(Math.max(1, Number.parseInt(body.max_pending_requests, 10) || 25), 200);
  }
  if (body.skip_vote_threshold !== undefined) {
    allowed.skip_vote_threshold = Math.min(Math.max(1, Number.parseInt(body.skip_vote_threshold, 10) || 3), 50);
  }

  const updated = updateSettings(allowed);
  broadcastEvent('settings_updated', { settings: updated });
  return res.json({ settings: updated });
});

router.get('/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  res.write(`event: connected\ndata: ${JSON.stringify({ queue: getPendingQueue() })}\n\n`);
  addSseClient(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(': heartbeat\n\n');
    } catch {
      clearInterval(heartbeat);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
  });
});

export default router;

