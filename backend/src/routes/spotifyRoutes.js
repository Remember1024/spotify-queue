import { Router } from 'express';
import { config } from '../config.js';
import { requireAdmin } from '../middleware/auth.js';
import {
  createOAuthState,
  disconnectSpotify,
  exchangeCodeForTokens,
  getAuthorizationUrl,
  getCurrentPlayback,
  getSpotifyStatus,
  SpotifyApiError,
} from '../services/spotifyService.js';
import { getPendingQueue, syncPlaybackWithQueue } from '../services/queueService.js';
import { getAllSettings } from '../database/db.js';

const router = Router();
const OAUTH_STATE_COOKIE = 'tsq_spotify_oauth_state';

router.get('/auth', requireAdmin, (req, res) => {
  try {
    const state = createOAuthState();
    res.cookie(OAUTH_STATE_COOKIE, state, {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 10 * 60 * 1000,
      path: '/',
    });
    const url = getAuthorizationUrl(state);
    if (req.query.mode === 'json') {
      return res.json({ url });
    }
    return res.redirect(url);
  } catch (err) {
    return res.status(err.status || 500).json({ error: err.message });
  }
});

router.get('/callback', async (req, res) => {
  const { code, state, error } = req.query;
  const savedState = req.cookies?.[OAUTH_STATE_COOKIE];
  res.clearCookie(OAUTH_STATE_COOKIE, { path: '/' });

  if (error) {
    return res.redirect(`${config.frontendUrl}/?spotify_error=${encodeURIComponent(String(error))}`);
  }

  if (!code || !state || !savedState || state !== savedState) {
    return res.redirect(
      `${config.frontendUrl}/?spotify_error=${encodeURIComponent('Invalid OAuth state. Please try connecting again.')}`
    );
  }

  try {
    await exchangeCodeForTokens(String(code));
    return res.redirect(`${config.frontendUrl}/?spotify=connected`);
  } catch (err) {
    const msg = err instanceof SpotifyApiError ? err.message : 'Spotify authentication failed.';
    return res.redirect(`${config.frontendUrl}/?spotify_error=${encodeURIComponent(msg)}`);
  }
});

router.post('/disconnect', requireAdmin, (req, res) => {
  disconnectSpotify();
  return res.json({ connected: false });
});

router.get('/status', requireAdmin, async (req, res) => {
  try {
    const status = await getSpotifyStatus();
    return res.json(status);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.get('/current', async (req, res) => {
  try {
    const playback = await getCurrentPlayback();
    syncPlaybackWithQueue(playback);
    const pending = getPendingQueue();
    const settings = getAllSettings();
    return res.json({
      connected: true,
      ...playback,
      nextRequest: settings.overlay_show_next && pending.length > 0 ? pending[0] : null,
      pendingCount: pending.length,
    });
  } catch (err) {
    if (err instanceof SpotifyApiError && err.code === 'NOT_CONNECTED') {
      return res.json({
        connected: false,
        isPlaying: false,
        device: null,
        track: null,
        progressMs: 0,
        nextRequest: null,
        pendingCount: getPendingQueue().length,
      });
    }
    return res.status(err.status || 500).json({
      connected: true,
      error: err.message,
      isPlaying: false,
      device: null,
      track: null,
      progressMs: 0,
    });
  }
});

export default router;

