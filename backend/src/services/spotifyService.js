import crypto from 'node:crypto';
import { config } from '../config.js';
import { getDb } from '../database/db.js';
import { decryptText, encryptText } from '../utils/crypto.js';

const SPOTIFY_AUTH_BASE = 'https://accounts.spotify.com';
const SPOTIFY_API_BASE = 'https://api.spotify.com/v1';

let refreshPromise = null;
let lastApiError = null;
let lastApiSuccessAt = null;

export class SpotifyApiError extends Error {
  constructor(message, status = 500, code = 'SPOTIFY_ERROR', retryAfter = null) {
    super(message);
    this.name = 'SpotifyApiError';
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

export function parseSpotifyTrackUrl(input) {
  if (!input || typeof input !== 'string') {
    return { valid: false, reason: 'Please provide a Spotify track URL.' };
  }

  const trimmed = input.trim();

  // Support spotify:track:<22-char-id>
  const uriMatch = /^spotify:track:([a-zA-Z0-9]{22})$/.exec(trimmed);
  if (uriMatch) {
    const trackId = uriMatch[1];
    return { valid: true, trackId, trackUri: `spotify:track:${trackId}` };
  }

  // Reject non-track spotify URIs explicitly
  if (/^spotify:(album|playlist|artist|episode|show):/i.test(trimmed)) {
    return { valid: false, reason: 'Only Spotify track links are allowed. Albums, playlists, and podcasts are not supported.' };
  }

  let url;
  try {
    url = new URL(trimmed);
  } catch {
    return { valid: false, reason: 'Invalid URL. Please send a valid open.spotify.com/track/... link.' };
  }

  if (url.hostname !== 'open.spotify.com' && url.hostname !== 'play.spotify.com') {
    return { valid: false, reason: 'Only open.spotify.com track links are accepted.' };
  }

  // Handle optional /intl-xx/ prefix: /track/<id> or /intl-en/track/<id>
  const parts = url.pathname.split('/').filter(Boolean);
  const trackIndex = parts[0]?.startsWith('intl-') ? 1 : 0;
  const resourceType = parts[trackIndex];
  const resourceId = parts[trackIndex + 1];

  if (resourceType !== 'track') {
    if (['album', 'playlist', 'artist', 'episode', 'show'].includes(resourceType)) {
      return {
        valid: false,
        reason: `Spotify ${resourceType} links are not allowed. Please request an individual track.`,
      };
    }
    return { valid: false, reason: 'Invalid Spotify link. Only track URLs are supported.' };
  }

  if (!resourceId || !/^[a-zA-Z0-9]{22}$/.test(resourceId)) {
    return { valid: false, reason: 'Invalid Spotify track ID.' };
  }

  return {
    valid: true,
    trackId: resourceId,
    trackUri: `spotify:track:${resourceId}`,
  };
}

export function createOAuthState() {
  return crypto.randomBytes(24).toString('hex');
}

export function getAuthorizationUrl(state) {
  if (!config.spotify.clientId || !config.spotify.clientSecret) {
    throw new SpotifyApiError('Spotify Client ID or Secret is not configured on the server.', 500, 'NOT_CONFIGURED');
  }

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: config.spotify.clientId,
    scope: config.spotify.scopes.join(' '),
    redirect_uri: config.spotify.redirectUri,
    state,
    show_dialog: 'true',
  });

  return `${SPOTIFY_AUTH_BASE}/authorize?${params.toString()}`;
}

function saveTokens({ accessToken, refreshToken, expiresIn, scope, userId, displayName }) {
  const db = getDb();
  const existing = db.prepare('SELECT refresh_token_enc, spotify_user_id, spotify_display_name FROM spotify_tokens WHERE id = 1').get();

  const accessEnc = encryptText(accessToken);
  const refreshEnc = refreshToken ? encryptText(refreshToken) : existing?.refresh_token_enc;
  if (!refreshEnc) {
    throw new SpotifyApiError('Missing refresh token from Spotify OAuth response.', 500, 'MISSING_REFRESH_TOKEN');
  }

  const expiresAt = Date.now() + Math.max(60, expiresIn - 60) * 1000;
  db.prepare(`
    INSERT INTO spotify_tokens (id, access_token_enc, refresh_token_enc, expires_at, scope, spotify_user_id, spotify_display_name, updated_at)
    VALUES (1, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      access_token_enc = excluded.access_token_enc,
      refresh_token_enc = excluded.refresh_token_enc,
      expires_at = excluded.expires_at,
      scope = COALESCE(excluded.scope, spotify_tokens.scope),
      spotify_user_id = COALESCE(excluded.spotify_user_id, spotify_tokens.spotify_user_id),
      spotify_display_name = COALESCE(excluded.spotify_display_name, spotify_tokens.spotify_display_name),
      updated_at = excluded.updated_at
  `).run(
    accessEnc,
    refreshEnc,
    expiresAt,
    scope || null,
    userId || existing?.spotify_user_id || null,
    displayName || existing?.spotify_display_name || null,
    Date.now()
  );
}

export async function exchangeCodeForTokens(code) {
  const basicAuth = Buffer.from(`${config.spotify.clientId}:${config.spotify.clientSecret}`).toString('base64');
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: config.spotify.redirectUri,
  });

  const res = await fetch(`${SPOTIFY_AUTH_BASE}/api/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basicAuth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    lastApiError = data.error_description || data.error || 'Token exchange failed';
    throw new SpotifyApiError(lastApiError, res.status, 'OAUTH_EXCHANGE_FAILED');
  }

  // Fetch user profile to store display name and ID
  const profileRes = await fetch(`${SPOTIFY_API_BASE}/me`, {
    headers: { Authorization: `Bearer ${data.access_token}` },
  });
  const profile = profileRes.ok ? await profileRes.json().catch(() => ({})) : {};

  saveTokens({
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresIn: data.expires_in || 3600,
    scope: data.scope,
    userId: profile.id || null,
    displayName: profile.display_name || profile.id || null,
  });

  lastApiError = null;
  lastApiSuccessAt = Date.now();
  return {
    userId: profile.id || null,
    displayName: profile.display_name || profile.id || null,
  };
}

export async function refreshAccessToken() {
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    const db = getDb();
    const row = db.prepare('SELECT refresh_token_enc FROM spotify_tokens WHERE id = 1').get();
    if (!row?.refresh_token_enc) {
      throw new SpotifyApiError('Spotify account is not connected.', 401, 'NOT_CONNECTED');
    }

    const refreshToken = decryptText(row.refresh_token_enc);
    const basicAuth = Buffer.from(`${config.spotify.clientId}:${config.spotify.clientSecret}`).toString('base64');
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    });

    const res = await fetch(`${SPOTIFY_AUTH_BASE}/api/token`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      lastApiError = data.error_description || data.error || 'Failed to refresh Spotify token';
      throw new SpotifyApiError(lastApiError, res.status, 'TOKEN_REFRESH_FAILED');
    }

    saveTokens({
      accessToken: data.access_token,
      refreshToken: data.refresh_token || null,
      expiresIn: data.expires_in || 3600,
      scope: data.scope || null,
    });

    lastApiError = null;
    lastApiSuccessAt = Date.now();
    return data.access_token;
  })();

  try {
    return await refreshPromise;
  } finally {
    refreshPromise = null;
  }
}

export async function getValidAccessToken() {
  const db = getDb();
  const row = db.prepare('SELECT access_token_enc, expires_at FROM spotify_tokens WHERE id = 1').get();
  if (!row) {
    throw new SpotifyApiError('Spotify account is not connected.', 401, 'NOT_CONNECTED');
  }

  if (Date.now() >= row.expires_at) {
    return refreshAccessToken();
  }

  return decryptText(row.access_token_enc);
}

export function disconnectSpotify() {
  const db = getDb();
  db.prepare('DELETE FROM spotify_tokens WHERE id = 1').run();
  lastApiError = null;
}

async function spotifyFetch(endpoint, options = {}, retried = false) {
  const token = await getValidAccessToken();
  const url = `${SPOTIFY_API_BASE}${endpoint}`;

  const res = await fetch(url, {
    ...options,
    headers: {
      Accept: 'application/json',
      ...(options.headers || {}),
      Authorization: `Bearer ${token}`,
    },
  });

  if (res.status === 401 && !retried) {
    await refreshAccessToken();
    return spotifyFetch(endpoint, options, true);
  }

  if (res.status === 429) {
    const retryAfter = Number.parseInt(res.headers.get('retry-after') || '5', 10);
    lastApiError = `Spotify rate limit exceeded. Retry after ${retryAfter}s.`;
    throw new SpotifyApiError(lastApiError, 429, 'RATE_LIMITED', retryAfter);
  }

  if (res.status === 204) {
    lastApiError = null;
    lastApiSuccessAt = Date.now();
    return null;
  }

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!res.ok) {
    const msg = data?.error?.message || `Spotify API error (${res.status})`;
    lastApiError = msg;

    if (res.status === 403) {
      throw new SpotifyApiError(
        'Spotify rejected the request (403). Ensure Spotify Premium is active and required scopes are granted.',
        403,
        'FORBIDDEN'
      );
    }
    if (res.status === 404) {
      throw new SpotifyApiError(
        'No active Spotify playback device found. Open Spotify Desktop and start or pause a track.',
        404,
        'NO_ACTIVE_DEVICE'
      );
    }

    throw new SpotifyApiError(msg, res.status, 'SPOTIFY_API_ERROR');
  }

  lastApiError = null;
  lastApiSuccessAt = Date.now();
  return data;
}

export async function getDevices() {
  const data = await spotifyFetch('/me/player/devices');
  return data?.devices || [];
}

export async function getCurrentPlayback() {
  const data = await spotifyFetch('/me/player');
  if (!data) {
    return {
      isPlaying: false,
      device: null,
      track: null,
      progressMs: 0,
    };
  }

  const item = data.item;
  const track =
    item && item.type === 'track'
      ? {
          id: item.id,
          uri: item.uri,
          name: item.name,
          artists: (item.artists || []).map((a) => a.name).join(', '),
          album: item.album?.name || '',
          albumArtUrl: item.album?.images?.[0]?.url || item.album?.images?.[1]?.url || null,
          durationMs: item.duration_ms || 0,
          externalUrl: item.external_urls?.spotify || null,
        }
      : null;

  return {
    isPlaying: Boolean(data.is_playing),
    device: data.device
      ? {
          id: data.device.id,
          name: data.device.name,
          type: data.device.type,
          isActive: data.device.is_active,
          volumePercent: data.device.volume_percent,
        }
      : null,
    track,
    progressMs: data.progress_ms || 0,
    timestamp: Date.now(),
  };
}

export async function getTrack(trackId) {
  const data = await spotifyFetch(`/tracks/${encodeURIComponent(trackId)}`);
  return {
    id: data.id,
    uri: data.uri,
    name: data.name,
    artists: (data.artists || []).map((a) => a.name).join(', '),
    album: data.album?.name || '',
    albumArtUrl: data.album?.images?.[0]?.url || data.album?.images?.[1]?.url || null,
    durationMs: data.duration_ms || 0,
    explicit: Boolean(data.explicit),
    externalUrl: data.external_urls?.spotify || `https://open.spotify.com/track/${data.id}`,
  };
}

export async function addTrackToQueue(trackUri, deviceId = null) {
  const params = new URLSearchParams({ uri: trackUri });
  if (deviceId) {
    params.set('device_id', deviceId);
  }
  await spotifyFetch(`/me/player/queue?${params.toString()}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
}

export async function skipToNextTrack(deviceId = null) {
  const params = deviceId ? `?${new URLSearchParams({ device_id: deviceId }).toString()}` : '';
  await spotifyFetch(`/me/player/next${params}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
}

export async function getSpotifyStatus() {
  const db = getDb();
  const row = db
    .prepare('SELECT expires_at, scope, spotify_user_id, spotify_display_name, updated_at FROM spotify_tokens WHERE id = 1')
    .get();

  const configured = Boolean(config.spotify.clientId && config.spotify.clientSecret);
  if (!row) {
    return {
      configured,
      connected: false,
      user: null,
      activeDevice: null,
      devices: [],
      lastError: lastApiError,
      lastSuccessAt: lastApiSuccessAt,
    };
  }

  let devices = [];
  let activeDevice = null;
  let apiReachable = true;

  try {
    devices = await getDevices();
    activeDevice = devices.find((d) => d.is_active) || devices[0] || null;
  } catch (err) {
    apiReachable = false;
    lastApiError = err.message;
  }

  return {
    configured,
    connected: true,
    apiReachable,
    user: {
      id: row.spotify_user_id,
      displayName: row.spotify_display_name,
    },
    scope: row.scope,
    tokenExpiresAt: row.expires_at,
    activeDevice,
    devices,
    lastError: lastApiError,
    lastSuccessAt: lastApiSuccessAt,
  };
}

