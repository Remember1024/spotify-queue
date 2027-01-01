import { Hono } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import {
  getChannelById,
  getChannelByLogin,
  getChannelByOverlayToken,
  getChannelSettings,
  updateChannelSettings,
} from './db/queries.js';
import {
  encryptText,
  randomHex,
  signSessionToken,
  verifySessionToken,
  verifyTwitchEventSubSignature,
} from './utils/crypto.js';
import {
  createSongRequestReward,
  deleteEventSubSubscription,
  exchangeTwitchCode,
  getTwitchAuthUrl,
  listCustomRewards,
  subscribeChannelPointsEventSub,
  subscribeFirstRedeemerEventSub,
  upsertChannelFromTwitchLogin,
} from './services/twitchService.js';
import {
  disconnectChannelSpotify,
  exchangeSpotifyCodeForChannel,
  getChannelCurrentPlayback,
  getChannelSpotifyCredentials,
  getChannelSpotifyQueue,
  getChannelSpotifyStatus,
  getSpotifyAuthUrl,
  SpotifyApiError,
} from './services/spotifyService.js';
import {
  addSongRequest,
  castSkipVote,
  clearPendingRequests,
  getPendingQueue,
  getRequestHistory,
  getUnifiedCurrentPlayback,
  getUserRules,
  handleChannelPointRedemption,
  removeSongRequest,
  RequestRuleError,
  setUserRule,
  syncPlaybackWithQueue,
  updateYouTubePlaybackState,
} from './services/queueService.js';
import {
  getFirstRedeemerOverlayDataByToken,
  getFirstRedeemerSession,
  getFirstRedeemerSettings,
  getFirstRedeemerStats,
  handleFirstRedeemerRedemption,
  handleStreamOffline,
  handleStreamOnline,
  resetFirstRedeemerOverlay,
  setLatestFirstRedemption,
  updateFirstRedeemerSettings,
} from './services/firstRedeemerService.js';

const SESSION_COOKIE = 'tsq_session';
const OAUTH_STATE_COOKIE = 'tsq_oauth_state';

export function createWorkerApp() {
  const app = new Hono();

  async function requireAuth(c, next) {
    const token = getCookie(c, SESSION_COOKIE);
    const session = await verifySessionToken(token, c.env.SESSION_SECRET);
    if (!session?.channelId) {
      return c.json({ error: 'Authentication required. Please sign in with Twitch.' }, 401);
    }
    c.set('session', session);
    return next();
  }

  // Lightweight health check (safe for external monitors; does not call Spotify API)
  app.get('/api/health', async (c) => {
    let dbOk = false;
    try {
      await c.env.DB.prepare('SELECT 1 AS ok').first();
      dbOk = true;
    } catch {
      dbOk = false;
    }
    return c.json({
      status: dbOk ? 'ok' : 'degraded',
      database: dbOk ? 'connected' : 'error',
      timestamp: Date.now(),
    });
  });

  // ---------------- Twitch OAuth ----------------
  app.get('/api/auth/twitch', (c) => {
    const state = randomHex(20);
    setCookie(c, OAUTH_STATE_COOKIE, state, {
      httpOnly: true,
      sameSite: 'Lax',
      path: '/',
      maxAge: 600,
    });
    return c.redirect(getTwitchAuthUrl(c.env, state));
  });

  app.get('/api/auth/twitch/callback', async (c) => {
    const { code, state, error } = c.req.query();
    const savedState = getCookie(c, OAUTH_STATE_COOKIE);
    deleteCookie(c, OAUTH_STATE_COOKIE, { path: '/' });

    if (error) {
      return c.redirect(`/?auth_error=${encodeURIComponent(error)}`);
    }
    if (!code || !state || !savedState || state !== savedState) {
      return c.redirect('/?auth_error=Invalid+OAuth+state');
    }

    try {
      const oauthResult = await exchangeTwitchCode(c.env, code);
      const channel = await upsertChannelFromTwitchLogin(c.env, oauthResult);
      const exp = Date.now() + 7 * 24 * 60 * 60 * 1000;
      const sessionToken = await signSessionToken(
        { channelId: channel.twitch_user_id, login: channel.twitch_login, exp },
        c.env.SESSION_SECRET
      );

      setCookie(c, SESSION_COOKIE, sessionToken, {
        httpOnly: true,
        sameSite: 'Lax',
        secure: c.env.APP_BASE_URL?.startsWith('https://'),
        path: '/',
        maxAge: 7 * 24 * 60 * 60,
      });

      return c.redirect('/');
    } catch (err) {
      return c.redirect(`/?auth_error=${encodeURIComponent(err.message || 'Twitch login failed')}`);
    }
  });

  app.post('/api/auth/logout', (c) => {
    deleteCookie(c, SESSION_COOKIE, { path: '/' });
    return c.json({ authenticated: false });
  });

  app.get('/api/auth/me', async (c) => {
    const token = getCookie(c, SESSION_COOKIE);
    const session = await verifySessionToken(token, c.env.SESSION_SECRET);
    if (!session?.channelId) {
      return c.json({ authenticated: false, channel: null });
    }
    const channel = await getChannelById(c.env.DB, session.channelId);
    if (!channel) {
      return c.json({ authenticated: false, channel: null });
    }
    return c.json({
      authenticated: true,
      channel: {
        id: channel.twitch_user_id,
        login: channel.twitch_login,
        displayName: channel.twitch_display_name,
        avatarUrl: channel.twitch_avatar_url,
        rewardId: channel.reward_id,
        rewardTitle: channel.reward_title,
        eventsubActive: Boolean(channel.eventsub_subscription_id),
        overlayToken: channel.overlay_token,
      },
    });
  });

  // ---------------- Twitch EventSub Webhook ----------------
  app.post('/api/twitch/eventsub', async (c) => {
    const rawBody = await c.req.text();
    const messageId = c.req.header('Twitch-Eventsub-Message-Id');
    const timestamp = c.req.header('Twitch-Eventsub-Message-Timestamp');
    const signature = c.req.header('Twitch-Eventsub-Message-Signature');
    const messageType = c.req.header('Twitch-Eventsub-Message-Type');

    const valid = await verifyTwitchEventSubSignature({
      messageId,
      timestamp,
      rawBody,
      signatureHeader: signature,
      secret: c.env.TWITCH_EVENTSUB_SECRET,
    });

    if (!valid) {
      return c.text('Invalid signature', 403);
    }

    const payload = JSON.parse(rawBody);

    if (messageType === 'webhook_callback_verification') {
      return c.text(payload.challenge, 200);
    }

    if (messageType === 'revocation') {
      const broadcasterId = payload?.subscription?.condition?.broadcaster_user_id;
      if (broadcasterId) {
        await c.env.DB.prepare(
          'UPDATE channels SET eventsub_subscription_id = NULL, updated_at = ? WHERE twitch_user_id = ?'
        )
          .bind(Date.now(), broadcasterId)
          .run();
      }
      return c.body(null, 204);
    }

    if (messageType === 'notification') {
      const subType = payload?.subscription?.type;
      const event = payload?.event;
      const broadcasterId = event?.broadcaster_user_id;

      if (subType === 'channel.channel_points_custom_reward_redemption.add' && event) {
        const work = (async () => {
          const channel = broadcasterId ? await getChannelById(c.env.DB, broadcasterId) : null;
          if (channel?.reward_id && event.reward?.id === channel.reward_id) {
            await handleChannelPointRedemption(c.env, event);
          } else {
            await handleFirstRedeemerRedemption(c.env.DB, event);
          }
        })();
        if (c.executionCtx?.waitUntil) {
          c.executionCtx.waitUntil(work);
        } else {
          await work;
        }
      } else if (subType === 'stream.online' && broadcasterId) {
        const work = handleStreamOnline(c.env.DB, broadcasterId);
        if (c.executionCtx?.waitUntil) c.executionCtx.waitUntil(work);
        else await work;
      } else if (subType === 'stream.offline' && broadcasterId) {
        const work = handleStreamOffline(c.env.DB, broadcasterId);
        if (c.executionCtx?.waitUntil) c.executionCtx.waitUntil(work);
        else await work;
      }
    }

    return c.body(null, 204);
  });

  // ---------------- Channel Points Rewards Management ----------------
  app.get('/api/twitch/rewards', requireAuth, async (c) => {
    const { channelId } = c.get('session');
    try {
      const rewards = await listCustomRewards(c.env, channelId);
      return c.json({ rewards });
    } catch (err) {
      return c.json({ error: err.message, rewards: [] }, 400);
    }
  });

  app.post('/api/twitch/rewards', requireAuth, async (c) => {
    const { channelId } = c.get('session');
    const body = await c.req.json().catch(() => ({}));
    try {
      const reward = await createSongRequestReward(c.env, channelId, {
        title: body.title || 'Song Request (Spotify)',
        cost: body.cost || 500,
      });

      const channel = await getChannelById(c.env.DB, channelId);
      if (channel?.eventsub_subscription_id) {
        await deleteEventSubSubscription(c.env, channel.eventsub_subscription_id);
      }

      const sub = await subscribeChannelPointsEventSub(c.env, channelId, reward.id);
      await c.env.DB.prepare(
        'UPDATE channels SET reward_id = ?, reward_title = ?, eventsub_subscription_id = ?, updated_at = ? WHERE twitch_user_id = ?'
      )
        .bind(reward.id, reward.title, sub?.id || 'active', Date.now(), channelId)
        .run();

      return c.json({ reward, subscribed: true });
    } catch (err) {
      return c.json({ error: err.message }, 400);
    }
  });

  app.post('/api/twitch/rewards/select', requireAuth, async (c) => {
    const { channelId } = c.get('session');
    const { rewardId, rewardTitle } = await c.req.json().catch(() => ({}));
    if (!rewardId) return c.json({ error: 'rewardId is required' }, 400);

    try {
      const channel = await getChannelById(c.env.DB, channelId);
      if (channel?.eventsub_subscription_id) {
        await deleteEventSubSubscription(c.env, channel.eventsub_subscription_id);
      }

      const sub = await subscribeChannelPointsEventSub(c.env, channelId, rewardId);
      await c.env.DB.prepare(
        'UPDATE channels SET reward_id = ?, reward_title = ?, eventsub_subscription_id = ?, updated_at = ? WHERE twitch_user_id = ?'
      )
        .bind(rewardId, rewardTitle || 'Custom Reward', sub?.id || 'active', Date.now(), channelId)
        .run();

      return c.json({ rewardId, subscribed: true });
    } catch (err) {
      return c.json({ error: err.message }, 400);
    }
  });

  // ---------------- Spotify OAuth & Playback ----------------
  app.get('/api/spotify/auth', requireAuth, async (c) => {
    const { channelId } = c.get('session');
    const state = randomHex(20);
    setCookie(c, OAUTH_STATE_COOKIE, state, {
      httpOnly: true,
      sameSite: 'Lax',
      path: '/',
      maxAge: 600,
    });
    const creds = await getChannelSpotifyCredentials(c.env, channelId);
    const url = getSpotifyAuthUrl(c.env, state, creds.clientId);
    if (c.req.query('mode') === 'json') {
      return c.json({ url });
    }
    return c.redirect(url);
  });

  app.put('/api/spotify/custom-app', requireAuth, async (c) => {
    const { channelId } = c.get('session');
    const { clientId, clientSecret, clear } = await c.req.json().catch(() => ({}));

    if (clear) {
      await c.env.DB.prepare(
        'UPDATE channels SET custom_spotify_client_id = NULL, custom_spotify_client_secret_enc = NULL, spotify_rate_limit_until = NULL, spotify_playback_cache = NULL, spotify_playback_cached_at = NULL, updated_at = ? WHERE twitch_user_id = ?'
      )
        .bind(Date.now(), channelId)
        .run();
      await disconnectChannelSpotify(c.env, channelId);
      return c.json({ usingCustomApp: false });
    }

    const cleanId = String(clientId || '').trim();
    const cleanSecret = String(clientSecret || '').trim();
    if (!cleanId || !cleanSecret) {
      return c.json({ error: 'Both Spotify Client ID and Client Secret are required.' }, 400);
    }

    const secretEnc = await encryptText(cleanSecret, c.env.SESSION_SECRET);
    await c.env.DB.prepare(
      'UPDATE channels SET custom_spotify_client_id = ?, custom_spotify_client_secret_enc = ?, spotify_rate_limit_until = NULL, spotify_playback_cache = NULL, spotify_playback_cached_at = NULL, updated_at = ? WHERE twitch_user_id = ?'
    )
      .bind(cleanId, secretEnc, Date.now(), channelId)
      .run();
    await disconnectChannelSpotify(c.env, channelId);

    return c.json({ usingCustomApp: true, customClientId: cleanId });
  });

  app.get('/api/spotify/callback', requireAuth, async (c) => {
    const { channelId } = c.get('session');
    const { code, state, error } = c.req.query();
    const savedState = getCookie(c, OAUTH_STATE_COOKIE);
    deleteCookie(c, OAUTH_STATE_COOKIE, { path: '/' });

    if (error) return c.redirect(`/?spotify_error=${encodeURIComponent(error)}`);
    if (!code || !state || !savedState || state !== savedState) {
      return c.redirect('/?spotify_error=Invalid+OAuth+state');
    }

    try {
      await exchangeSpotifyCodeForChannel(c.env, channelId, code);
      return c.redirect('/?spotify=connected');
    } catch (err) {
      return c.redirect(`/?spotify_error=${encodeURIComponent(err.message || 'Spotify auth failed')}`);
    }
  });

  app.post('/api/spotify/disconnect', requireAuth, async (c) => {
    const { channelId } = c.get('session');
    await disconnectChannelSpotify(c.env, channelId);
    return c.json({ connected: false });
  });

  app.get('/api/spotify/status', requireAuth, async (c) => {
    const { channelId } = c.get('session');
    const status = await getChannelSpotifyStatus(c.env, channelId);
    return c.json(status);
  });

  app.get('/api/spotify/current', requireAuth, async (c) => {
    const { channelId } = c.get('session');
    const data = await getUnifiedCurrentPlayback(c.env, channelId);
    return c.json(data);
  });

  app.post('/api/youtube/state', requireAuth, async (c) => {
    const { channelId } = c.get('session');
    const body = await c.req.json().catch(() => ({}));
    try {
      const result = await updateYouTubePlaybackState(c.env.DB, channelId, body);
      return c.json(result);
    } catch (err) {
      return c.json({ error: err.message }, err.status || 400);
    }
  });

  // ---------------- First Redeemer Overlay & Settings ----------------
  app.get('/api/first-redeemer', requireAuth, async (c) => {
    const { channelId } = c.get('session');
    const [settings, session] = await Promise.all([
      getFirstRedeemerSettings(c.env.DB, channelId),
      getFirstRedeemerSession(c.env.DB, channelId),
    ]);
    return c.json({ settings, session });
  });

  app.put('/api/first-redeemer/settings', requireAuth, async (c) => {
    const { channelId } = c.get('session');
    const body = await c.req.json().catch(() => ({}));
    if (body.customSoundData && (!String(body.customSoundData).startsWith('data:audio/') || body.customSoundData.length > 750000)) {
      return c.json({ error: 'Sound file must be audio and under 500KB.' }, 400);
    }
    const settings = await updateFirstRedeemerSettings(c.env.DB, channelId, body);
    return c.json({ settings });
  });

  app.post('/api/first-redeemer/subscribe', requireAuth, async (c) => {
    const { channelId } = c.get('session');
    try {
      const results = await subscribeFirstRedeemerEventSub(c.env, channelId);
      const allOk = results.every((r) => r.ok);
      await updateFirstRedeemerSettings(c.env.DB, channelId, { eventsubActive: allOk });
      return c.json({ ok: allOk, results });
    } catch (err) {
      return c.json({ error: err.message }, 400);
    }
  });

  app.post('/api/first-redeemer/test', requireAuth, async (c) => {
    const { channelId } = c.get('session');
    const { userName, displayName, rewardTitle } = await c.req.json().catch(() => ({}));
    const settings = await getFirstRedeemerSettings(c.env.DB, channelId);
    const finalTitle =
      rewardTitle || (settings.whitelistWords?.length > 0 ? settings.whitelistWords[0] : 'คนแรกเลยล่ะ');

    const redemption = await setLatestFirstRedemption(c.env.DB, channelId, {
      id: `test_${Date.now()}`,
      rewardId: `test_reward_${Date.now()}`,
      rewardTitle: finalTitle,
      userId: '999999999',
      userName: userName || 'itsmeflos01',
      displayName: displayName || userName || 'itsmeflos01',
      isTest: true,
    });
    return c.json({ ok: true, redemption });
  });

  app.post('/api/first-redeemer/reset', requireAuth, async (c) => {
    const { channelId } = c.get('session');
    await resetFirstRedeemerOverlay(c.env.DB, channelId);
    return c.json({ ok: true });
  });

  app.get('/api/first-redeemer/stats', requireAuth, async (c) => {
    const { channelId } = c.get('session');
    const stats = await getFirstRedeemerStats(c.env.DB, channelId);
    return c.json(stats);
  });

  app.get('/api/first-redeemer/overlay/:token', async (c) => {
    const data = await getFirstRedeemerOverlayDataByToken(c.env.DB, c.req.param('token'));
    if (!data) return c.json({ error: 'Invalid overlay token' }, 404);
    return c.json(data);
  });

  // ---------------- Public Per-Channel OBS Overlay ----------------
  app.get('/api/overlay/:token', async (c) => {
    const token = c.req.param('token');
    const channel = await getChannelByOverlayToken(c.env.DB, token);
    if (!channel) {
      return c.json({ error: 'Invalid overlay token' }, 404);
    }
    const data = await getUnifiedCurrentPlayback(c.env, channel.twitch_user_id);
    return c.json(data);
  });

  // ---------------- Song Requests & Settings ----------------
  app.get('/api/song-request/queue', requireAuth, async (c) => {
    const { channelId } = c.get('session');
    const queue = await getPendingQueue(c.env.DB, channelId);
    return c.json({ queue });
  });

  app.get('/api/song-request/history', requireAuth, async (c) => {
    const { channelId } = c.get('session');
    const limit = Number.parseInt(c.req.query('limit') || '50', 10);
    const history = await getRequestHistory(c.env.DB, channelId, limit);
    return c.json({ history });
  });

  app.post('/api/song-request/add', requireAuth, async (c) => {
    const { channelId, login } = c.get('session');
    const { url, requestedBy } = await c.req.json().catch(() => ({}));
    try {
      const result = await addSongRequest(c.env, channelId, {
        urlOrUri: url,
        requesterLogin: requestedBy || login,
        requesterDisplay: requestedBy || login,
        source: 'dashboard',
        isModerator: true,
        bypassRules: true,
      });
      return c.json(result, 201);
    } catch (err) {
      if (err instanceof RequestRuleError || err instanceof SpotifyApiError) {
        return c.json({ error: err.message, code: err.code }, err.status);
      }
      return c.json({ error: 'Failed to add song request.' }, 500);
    }
  });

  app.delete('/api/song-request/:id', requireAuth, async (c) => {
    const { channelId } = c.get('session');
    const id = Number.parseInt(c.req.param('id'), 10);
    try {
      const removed = await removeSongRequest(c.env.DB, channelId, id, 'dashboard');
      return c.json({ removed });
    } catch (err) {
      return c.json({ error: err.message }, err.status || 400);
    }
  });

  app.post('/api/song-request/clear', requireAuth, async (c) => {
    const { channelId } = c.get('session');
    const cleared = await clearPendingRequests(c.env.DB, channelId, 'dashboard');
    return c.json({ cleared });
  });

  app.post('/api/song-request/skip', requireAuth, async (c) => {
    const { channelId, login } = c.get('session');
    try {
      const result = await castSkipVote(c.env, channelId, {
        voterLogin: login,
        voterDisplay: login,
        forceSkip: true,
      });
      return c.json(result);
    } catch (err) {
      return c.json({ error: err.message }, err.status || 400);
    }
  });

  app.get('/api/song-request/user-rules', requireAuth, async (c) => {
    const { channelId } = c.get('session');
    return c.json({ rules: await getUserRules(c.env.DB, channelId) });
  });

  app.post('/api/song-request/user-rules', requireAuth, async (c) => {
    const { channelId } = c.get('session');
    const { userLogin, rule, note } = await c.req.json().catch(() => ({}));
    try {
      const rules = await setUserRule(c.env.DB, channelId, userLogin, rule, note);
      return c.json({ rules });
    } catch (err) {
      return c.json({ error: err.message }, err.status || 400);
    }
  });

  app.get('/api/settings', requireAuth, async (c) => {
    const { channelId } = c.get('session');
    return c.json({ settings: await getChannelSettings(c.env.DB, channelId) });
  });

  app.put('/api/settings', requireAuth, async (c) => {
    const { channelId } = c.get('session');
    const body = await c.req.json().catch(() => ({}));
    const allowed = {};
    for (const key of [
      'requests_enabled',
      'channel_points_enabled',
      'auto_refund_on_error',
      'prevent_duplicates',
      'mod_bypass_limits',
      'allow_explicit',
      'overlay_show_next',
      'fossabot_enabled',
    ]) {
      if (typeof body[key] === 'boolean') allowed[key] = body[key];
    }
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
    if (body.overlay_next_count !== undefined) {
      allowed.overlay_next_count = Math.min(Math.max(0, Number.parseInt(body.overlay_next_count, 10) || 0), 4);
    }

    if (['both', 'spotify', 'youtube'].includes(body.allowed_provider)) {
      allowed.allowed_provider = body.allowed_provider;
    }
    if (['modern', 'minimal', 'compact', 'neon', 'bar'].includes(body.overlay_preset)) {
      allowed.overlay_preset = body.overlay_preset;
    }

    const settings = await updateChannelSettings(c.env.DB, channelId, allowed);
    return c.json({ settings });
  });

  // ---------------- Multi-Tenant Fossabot Custom API (Optional Chat Commands) ----------------
  async function verifyFossabotMultiTenant(c, next) {
    const token = c.req.header('x-fossabot-customapitoken');
    if (!token) return c.text('Unauthorized: Missing Fossabot token.', 401);

    const apiBase = (c.env.FOSSABOT_API_BASE || 'https://api.fossabot.com/v2').replace(/\/$/, '');
    const validateRes = await fetch(`${apiBase}/customapi/validate/${encodeURIComponent(token)}`);
    if (!validateRes.ok) return c.text('Unauthorized: Invalid Fossabot token.', 401);

    const validateData = await validateRes.json().catch(() => null);
    if (!validateData?.context_url) return c.text('Unauthorized.', 401);

    const ctxRes = await fetch(validateData.context_url).catch(() => null);
    const ctx = ctxRes?.ok ? await ctxRes.json().catch(() => null) : null;

    const providerId = ctx?.channel?.provider_id || c.req.header('x-fossabot-channelproviderid');
    const login = (ctx?.channel?.login || c.req.header('x-fossabot-channellogin') || '').toLowerCase();

    let channel = providerId ? await getChannelById(c.env.DB, String(providerId)) : null;
    if (!channel && login) {
      channel = await getChannelByLogin(c.env.DB, login);
    }
    if (!channel) {
      return c.text('Channel is not registered on the Song Request web app yet.', 404);
    }

    const settings = await getChannelSettings(c.env.DB, channel.twitch_user_id);
    if (!settings.fossabot_enabled) {
      return c.text('Fossabot chat commands are disabled for this channel.', 503);
    }

    const user = ctx?.message?.user || {};
    const roles = Array.isArray(user.roles) ? user.roles.map((r) => String(r?.name || r).toLowerCase()) : [];
    const userLogin = (user.login || c.req.header('x-fossabot-message-userlogin') || '').toLowerCase();

    c.set('fossabot', {
      channel,
      userLogin,
      userDisplay: user.display_name || c.req.header('x-fossabot-message-userdisplayname') || userLogin,
      userId: String(user.provider_id || c.req.header('x-fossabot-message-userproviderid') || ''),
      isModerator:
        userLogin === channel.twitch_login ||
        roles.includes('broadcaster') ||
        roles.includes('moderator') ||
        roles.includes('mod'),
    });
    return next();
  }

  app.get('/api/fossabot/sr', verifyFossabotMultiTenant, async (c) => {
    const { channel, userLogin, userDisplay, userId, isModerator } = c.get('fossabot');
    const q = (c.req.query('q') || '').trim();
    if (!q) return c.text(`@${userDisplay}, usage: !sr <Spotify/YouTube link or song name>`);

    try {
      const { track } = await addSongRequest(c.env, channel.twitch_user_id, {
        urlOrUri: q,
        requesterLogin: userLogin,
        requesterDisplay: userDisplay,
        requesterId: userId,
        source: 'fossabot',
        isModerator,
      });
      return c.text(`Added: "${track.name}" by ${track.artists} (@${userDisplay})`);
    } catch (err) {
      return c.text(err.message || 'Could not queue track.');
    }
  });

  app.get('/api/fossabot/song', verifyFossabotMultiTenant, async (c) => {
    const { channel } = c.get('fossabot');
    try {
      const playback = await getChannelCurrentPlayback(c.env, channel.twitch_user_id);
      if (!playback.track) return c.text('No track is currently playing.');
      return c.text(`Now Playing: "${playback.track.name}" by ${playback.track.artists}`);
    } catch (err) {
      return c.text(err.message || 'Unable to fetch current track.');
    }
  });

  app.get('/api/fossabot/queue', verifyFossabotMultiTenant, async (c) => {
    const { channel } = c.get('fossabot');
    try {
      const spotifyQueue = await getChannelSpotifyQueue(c.env, channel.twitch_user_id);
      if (spotifyQueue.queue.length > 0) {
        const list = spotifyQueue.queue
          .slice(0, 4)
          .map((item, i) => `${i + 1}. "${item.name}" - ${item.artists}`)
          .join(' | ');
        const extra = spotifyQueue.queue.length > 4 ? ` (+${spotifyQueue.queue.length - 4} more)` : '';
        return c.text(`Spotify Queue (${spotifyQueue.queue.length}): ${list}${extra}`);
      }
    } catch {
      // Fallback to D1 pending queue (e.g. YouTube-only or Spotify not connected)
    }

    const pending = await getPendingQueue(c.env.DB, channel.twitch_user_id);
    if (pending.length === 0) return c.text('The song request queue is empty.');
    const list = pending
      .slice(0, 3)
      .map((item, i) => `${i + 1}. "${item.track_name}" (@${item.requester_display})`)
      .join(' | ');
    return c.text(`Queue (${pending.length}): ${list}`);
  });

  app.get('/api/fossabot/skip', verifyFossabotMultiTenant, async (c) => {
    const { channel, userLogin, userDisplay } = c.get('fossabot');
    try {
      const res = await castSkipVote(c.env, channel.twitch_user_id, {
        voterLogin: userLogin,
        voterDisplay: userDisplay,
      });
      return c.text(
        res.skipped
          ? `Skip vote passed (${res.votes}/${res.threshold})! Skipping "${res.track.name}".`
          : `Skip vote (${res.votes}/${res.threshold}) for "${res.track.name}".`
      );
    } catch (err) {
      return c.text(err.message || 'Unable to vote skip.');
    }
  });

  app.get('/api/fossabot/help', verifyFossabotMultiTenant, (c) => {
    return c.text('Music Commands: !sr <Spotify track link> | !song | !queue | !skip');
  });

  // ---------------- Universal Bot Endpoints (Nightbot, StreamElements, Streamlabs, etc.) ----------------
  function parseBotViewer(c, channel) {
    const nbUserHeader = c.req.header('Nightbot-User');
    if (nbUserHeader) {
      const params = new URLSearchParams(nbUserHeader);
      const name = (params.get('name') || '').trim().toLowerCase();
      const displayName = (params.get('displayName') || name || 'viewer').trim();
      const level = (params.get('userLevel') || '').toLowerCase();
      return {
        userLogin: name || 'viewer',
        userDisplay: displayName,
        userId: params.get('providerId') || null,
        isModerator:
          name === channel.twitch_login || level === 'owner' || level === 'moderator',
      };
    }

    const rawUser = (c.req.query('user') || 'viewer').trim();
    const cleanLogin = rawUser.replace(/^@/, '').toLowerCase() || 'viewer';
    return {
      userLogin: cleanLogin,
      userDisplay: rawUser.replace(/^@/, '') || 'viewer',
      userId: null,
      isModerator: cleanLogin === channel.twitch_login,
    };
  }

  app.get('/api/chat/:token/queue', async (c) => {
    const channel = await getChannelByOverlayToken(c.env.DB, c.req.param('token'));
    if (!channel) return c.text('Invalid channel token.', 404);

    try {
      const spotifyQueue = await getChannelSpotifyQueue(c.env, channel.twitch_user_id);
      if (spotifyQueue.queue.length > 0) {
        const list = spotifyQueue.queue
          .slice(0, 4)
          .map((item, i) => `${i + 1}. "${item.name}" - ${item.artists}`)
          .join(' | ');
        const extra = spotifyQueue.queue.length > 4 ? ` (+${spotifyQueue.queue.length - 4} more)` : '';
        return c.text(`Spotify Queue (${spotifyQueue.queue.length}): ${list}${extra}`);
      }
    } catch {
      // Fallback to D1 pending queue
    }

    const pending = await getPendingQueue(c.env.DB, channel.twitch_user_id);
    if (pending.length === 0) return c.text('The song request queue is empty.');
    const list = pending
      .slice(0, 3)
      .map((item, i) => `${i + 1}. "${item.track_name}" (@${item.requester_display})`)
      .join(' | ');
    return c.text(`Queue (${pending.length}): ${list}`);
  });

  app.get('/api/chat/:token/song', async (c) => {
    const channel = await getChannelByOverlayToken(c.env.DB, c.req.param('token'));
    if (!channel) return c.text('Invalid channel token.', 404);

    const playback = await getUnifiedCurrentPlayback(c.env, channel.twitch_user_id);
    if (!playback?.track) return c.text('No track is currently playing.');
    return c.text(`Now Playing: "${playback.track.name}" by ${playback.track.artists}`);
  });

  app.get('/api/chat/:token/sr', async (c) => {
    const channel = await getChannelByOverlayToken(c.env.DB, c.req.param('token'));
    if (!channel) return c.text('Invalid channel token.', 404);

    const { userLogin, userDisplay, userId, isModerator } = parseBotViewer(c, channel);
    const q = (c.req.query('q') || '').trim();
    if (!q) return c.text(`@${userDisplay}, usage: !sr <Spotify/YouTube link or song name>`);

    try {
      const { track } = await addSongRequest(c.env, channel.twitch_user_id, {
        urlOrUri: q,
        requesterLogin: userLogin,
        requesterDisplay: userDisplay,
        requesterId: userId,
        source: 'chat_bot',
        isModerator,
      });
      return c.text(`Added: "${track.name}" by ${track.artists} (@${userDisplay})`);
    } catch (err) {
      return c.text(err.message || 'Could not queue track.');
    }
  });

  app.get('/api/chat/:token/skip', async (c) => {
    const channel = await getChannelByOverlayToken(c.env.DB, c.req.param('token'));
    if (!channel) return c.text('Invalid channel token.', 404);

    const { userLogin, userDisplay } = parseBotViewer(c, channel);
    try {
      const res = await castSkipVote(c.env, channel.twitch_user_id, {
        voterLogin: userLogin,
        voterDisplay: userDisplay,
      });
      return c.text(
        res.skipped
          ? `Skip vote passed (${res.votes}/${res.threshold})! Skipping "${res.track.name}".`
          : `Skip vote (${res.votes}/${res.threshold}) for "${res.track.name}".`
      );
    } catch (err) {
      return c.text(err.message || 'Unable to vote skip.');
    }
  });

  app.get('/api/chat/:token/help', async (c) => {
    const channel = await getChannelByOverlayToken(c.env.DB, c.req.param('token'));
    if (!channel) return c.text('Invalid channel token.', 404);
    return c.text('Music Commands: !sr <link or song name> | !song | !queue | !skip');
  });

  // Serve React SPA static assets on Cloudflare Workers
  app.all('*', async (c) => {
    if (c.env.ASSETS) {
      return c.env.ASSETS.fetch(c.req.raw);
    }
    return c.text('Not Found', 404);
  });

  return app;
}

const app = createWorkerApp();
export default app;

