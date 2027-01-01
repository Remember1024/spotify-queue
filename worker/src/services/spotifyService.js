import { decryptText, encryptText } from '../utils/crypto.js';

const SPOTIFY_AUTH_BASE = 'https://accounts.spotify.com';
const SPOTIFY_API_BASE = 'https://api.spotify.com/v1';

export const SPOTIFY_SCOPES = [
  'user-modify-playback-state',
  'user-read-playback-state',
  'user-read-currently-playing',
];

export class SpotifyApiError extends Error {
  constructor(message, status = 500, code = 'SPOTIFY_ERROR') {
    super(message);
    this.name = 'SpotifyApiError';
    this.status = status;
    this.code = code;
  }
}

export function parseSpotifyTrackUrl(input) {
  if (!input || typeof input !== 'string') {
    return { valid: false, reason: 'Please provide a Spotify track URL.' };
  }

  // Extract first URL-like token if viewer wrote extra text around the link
  const urlMatch = input.match(/https?:\/\/(?:open|play)\.spotify\.com\/[^\s]+/i);
  const candidate = urlMatch ? urlMatch[0] : input.trim();

  const uriMatch = /^spotify:track:([a-zA-Z0-9]{22})$/.exec(candidate);
  if (uriMatch) {
    return {
      valid: true,
      trackId: uriMatch[1],
      trackUri: `spotify:track:${uriMatch[1]}`,
    };
  }

  if (/^spotify:(album|playlist|artist|episode|show):/i.test(candidate)) {
    return {
      valid: false,
      reason: 'Only Spotify track links are allowed. Albums, playlists, and podcasts are not supported.',
    };
  }

  let url;
  try {
    url = new URL(candidate);
  } catch {
    return { valid: false, reason: 'Invalid URL. Please send an open.spotify.com/track/... link.' };
  }

  if (url.hostname !== 'open.spotify.com' && url.hostname !== 'play.spotify.com') {
    return { valid: false, reason: 'Only open.spotify.com track links are accepted.' };
  }

  const parts = url.pathname.split('/').filter(Boolean);
  const trackIndex = parts[0]?.startsWith('intl-') ? 1 : 0;
  const resourceType = parts[trackIndex];
  const resourceId = parts[trackIndex + 1];

  if (resourceType !== 'track') {
    if (['album', 'playlist', 'artist', 'episode', 'show'].includes(resourceType)) {
      return {
        valid: false,
        reason: `Spotify ${resourceType} links are not allowed. Please request a single track.`,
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

export async function getChannelSpotifyCredentials(env, channelId) {
  const row = await env.DB.prepare(
    'SELECT custom_spotify_client_id, custom_spotify_client_secret_enc FROM channels WHERE twitch_user_id = ?'
  )
    .bind(channelId)
    .first();

  if (row?.custom_spotify_client_id && row?.custom_spotify_client_secret_enc) {
    const clientSecret = await decryptText(row.custom_spotify_client_secret_enc, env.SESSION_SECRET);
    return {
      clientId: row.custom_spotify_client_id,
      clientSecret,
      isCustom: true,
    };
  }

  return {
    clientId: env.SPOTIFY_CLIENT_ID,
    clientSecret: env.SPOTIFY_CLIENT_SECRET,
    isCustom: false,
  };
}

export function getSpotifyAuthUrl(env, state, clientIdOverride = null) {
  const redirectUri = `${env.APP_BASE_URL}/api/spotify/callback`;
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientIdOverride || env.SPOTIFY_CLIENT_ID,
    scope: SPOTIFY_SCOPES.join(' '),
    redirect_uri: redirectUri,
    state,
    show_dialog: 'true',
  });
  return `${SPOTIFY_AUTH_BASE}/authorize?${params.toString()}`;
}

async function saveChannelSpotifyTokens(env, channelId, {
  accessToken,
  refreshToken,
  expiresIn,
  scope,
  userId,
  displayName,
}) {
  const existing = await env.DB.prepare(
    'SELECT refresh_token_enc, spotify_user_id, spotify_display_name FROM spotify_tokens WHERE channel_id = ?'
  )
    .bind(channelId)
    .first();

  const accessEnc = await encryptText(accessToken, env.SESSION_SECRET);
  const refreshEnc = refreshToken
    ? await encryptText(refreshToken, env.SESSION_SECRET)
    : existing?.refresh_token_enc;

  if (!refreshEnc) {
    throw new SpotifyApiError('Missing refresh token from Spotify OAuth.', 500, 'MISSING_REFRESH_TOKEN');
  }

  const expiresAt = Date.now() + Math.max(60, expiresIn - 60) * 1000;
  await env.DB.prepare(
    `INSERT INTO spotify_tokens (
      channel_id, access_token_enc, refresh_token_enc, expires_at, scope,
      spotify_user_id, spotify_display_name, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(channel_id) DO UPDATE SET
      access_token_enc = excluded.access_token_enc,
      refresh_token_enc = excluded.refresh_token_enc,
      expires_at = excluded.expires_at,
      scope = COALESCE(excluded.scope, spotify_tokens.scope),
      spotify_user_id = COALESCE(excluded.spotify_user_id, spotify_tokens.spotify_user_id),
      spotify_display_name = COALESCE(excluded.spotify_display_name, spotify_tokens.spotify_display_name),
      updated_at = excluded.updated_at`
  )
    .bind(
      channelId,
      accessEnc,
      refreshEnc,
      expiresAt,
      scope || null,
      userId || existing?.spotify_user_id || null,
      displayName || existing?.spotify_display_name || null,
      Date.now()
    )
    .run();
}

export async function exchangeSpotifyCodeForChannel(env, channelId, code) {
  const creds = await getChannelSpotifyCredentials(env, channelId);
  const basicAuth = btoa(`${creds.clientId}:${creds.clientSecret}`);
  const redirectUri = `${env.APP_BASE_URL}/api/spotify/callback`;
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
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
    const rawMsg = data.error_description || data.error || 'Spotify token exchange failed';
    if (data.error === 'invalid_client') {
      throw new SpotifyApiError('Invalid Spotify Client ID or Client Secret.', res.status, 'INVALID_CLIENT');
    }
    if (String(rawMsg).toLowerCase().includes('redirect')) {
      throw new SpotifyApiError(
        'Spotify Redirect URI mismatch. Ensure https://twitch-spotify-queue.imm28653.workers.dev/api/spotify/callback is added in your Spotify App.',
        res.status,
        'REDIRECT_URI_MISMATCH'
      );
    }
    throw new SpotifyApiError(rawMsg, res.status, 'OAUTH_ERROR');
  }

  const profileRes = await fetch(`${SPOTIFY_API_BASE}/me`, {
    headers: { Authorization: `Bearer ${data.access_token}` },
  });
  const profile = profileRes.ok ? await profileRes.json().catch(() => ({})) : {};

  await saveChannelSpotifyTokens(env, channelId, {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresIn: data.expires_in || 3600,
    scope: data.scope,
    userId: profile.id || null,
    displayName: profile.display_name || profile.id || null,
  });

  // Clear any previous rate-limit backoff / stale cache on fresh OAuth connect
  await env.DB.prepare(
    'UPDATE channels SET spotify_rate_limit_until = NULL, spotify_playback_cache = NULL, spotify_playback_cached_at = NULL WHERE twitch_user_id = ?'
  )
    .bind(channelId)
    .run();
}

export async function refreshChannelSpotifyToken(env, channelId) {
  const row = await env.DB.prepare('SELECT refresh_token_enc FROM spotify_tokens WHERE channel_id = ?')
    .bind(channelId)
    .first();

  if (!row?.refresh_token_enc) {
    throw new SpotifyApiError('Spotify account is not connected for this channel.', 401, 'NOT_CONNECTED');
  }

  const refreshToken = await decryptText(row.refresh_token_enc, env.SESSION_SECRET);
  const creds = await getChannelSpotifyCredentials(env, channelId);
  const basicAuth = btoa(`${creds.clientId}:${creds.clientSecret}`);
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
    throw new SpotifyApiError(data.error_description || data.error || 'Failed to refresh Spotify token', res.status);
  }

  await saveChannelSpotifyTokens(env, channelId, {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || null,
    expiresIn: data.expires_in || 3600,
    scope: data.scope || null,
  });

  return data.access_token;
}

export async function getValidSpotifyToken(env, channelId) {
  const row = await env.DB.prepare('SELECT access_token_enc, expires_at FROM spotify_tokens WHERE channel_id = ?')
    .bind(channelId)
    .first();
  if (!row) {
    throw new SpotifyApiError('Spotify account is not connected.', 401, 'NOT_CONNECTED');
  }
  if (Date.now() >= row.expires_at) {
    return refreshChannelSpotifyToken(env, channelId);
  }
  return decryptText(row.access_token_enc, env.SESSION_SECRET);
}

export async function disconnectChannelSpotify(env, channelId) {
  await env.DB.prepare('DELETE FROM spotify_tokens WHERE channel_id = ?').bind(channelId).run();
}

async function spotifyFetch(env, channelId, endpoint, options = {}, retried = false) {
  const channel = await env.DB.prepare('SELECT spotify_rate_limit_until FROM channels WHERE twitch_user_id = ?')
    .bind(channelId)
    .first();

  if (channel?.spotify_rate_limit_until && Date.now() < channel.spotify_rate_limit_until) {
    const waitSec = Math.ceil((channel.spotify_rate_limit_until - Date.now()) / 1000);
    throw new SpotifyApiError(`Spotify rate limit active. Retry in ${waitSec}s.`, 429, 'RATE_LIMITED');
  }

  const token = await getValidSpotifyToken(env, channelId);
  const res = await fetch(`${SPOTIFY_API_BASE}${endpoint}`, {
    ...options,
    headers: {
      Accept: 'application/json',
      ...(options.headers || {}),
      Authorization: `Bearer ${token}`,
    },
  });

  if (res.status === 401 && !retried) {
    await refreshChannelSpotifyToken(env, channelId);
    return spotifyFetch(env, channelId, endpoint, options, true);
  }

  if (res.status === 429) {
    const retryAfter = Number.parseInt(res.headers.get('retry-after') || '30', 10);
    const backoffUntil = Date.now() + Math.max(5, retryAfter) * 1000;
    await env.DB.prepare('UPDATE channels SET spotify_rate_limit_until = ? WHERE twitch_user_id = ?')
      .bind(backoffUntil, channelId)
      .run();
    throw new SpotifyApiError(`Spotify rate limit exceeded. Retry in ${retryAfter}s.`, 429, 'RATE_LIMITED');
  }

  if (res.status === 204) return null;

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!res.ok) {
    if (res.status === 403) {
      throw new SpotifyApiError('Spotify Premium and required playback scopes are needed.', 403, 'FORBIDDEN');
    }
    if (res.status === 404) {
      throw new SpotifyApiError(
        'No active Spotify playback device found. Open Spotify Desktop and play/pause a song.',
        404,
        'NO_ACTIVE_DEVICE'
      );
    }
    throw new SpotifyApiError(data?.error?.message || `Spotify API error (${res.status})`, res.status);
  }

  return data;
}

export async function getChannelDevices(env, channelId) {
  const data = await spotifyFetch(env, channelId, '/me/player/devices');
  return data?.devices || [];
}

export async function getChannelCurrentPlayback(env, channelId) {
  // Return 8-second D1 cache to prevent duplicate Spotify API calls across Dashboard + OBS sources
  const cachedRow = await env.DB.prepare(
    'SELECT spotify_playback_cache, spotify_playback_cached_at FROM channels WHERE twitch_user_id = ?'
  )
    .bind(channelId)
    .first();

  if (
    cachedRow?.spotify_playback_cache &&
    cachedRow?.spotify_playback_cached_at &&
    Date.now() - cachedRow.spotify_playback_cached_at < 8000
  ) {
    try {
      const parsed = JSON.parse(cachedRow.spotify_playback_cache);
      if (parsed.isPlaying && parsed.timestamp) {
        parsed.progressMs = Math.min(
          parsed.track?.durationMs || parsed.progressMs,
          (parsed.progressMs || 0) + (Date.now() - parsed.timestamp)
        );
      }
      return parsed;
    } catch {
      // ignore invalid cache
    }
  }

  const data = await spotifyFetch(env, channelId, '/me/player');
  if (!data) {
    const empty = { isPlaying: false, device: null, track: null, progressMs: 0, timestamp: Date.now() };
    await env.DB.prepare(
      'UPDATE channels SET spotify_playback_cache = ?, spotify_playback_cached_at = ? WHERE twitch_user_id = ?'
    )
      .bind(JSON.stringify(empty), Date.now(), channelId)
      .run();
    return empty;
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

  const result = {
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

  await env.DB.prepare(
    'UPDATE channels SET spotify_playback_cache = ?, spotify_playback_cached_at = ? WHERE twitch_user_id = ?'
  )
    .bind(JSON.stringify(result), Date.now(), channelId)
    .run();

  return result;
}

export async function getSpotifyTrack(env, channelId, trackId) {
  const data = await spotifyFetch(env, channelId, `/tracks/${encodeURIComponent(trackId)}`);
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

export async function searchSpotifyTrack(env, channelId, query) {
  const params = new URLSearchParams({
    q: query,
    type: 'track',
    limit: '1',
  });
  const data = await spotifyFetch(env, channelId, `/search?${params.toString()}`);
  const item = data?.tracks?.items?.[0];
  if (!item) return null;
  return {
    id: item.id,
    uri: item.uri,
    name: item.name,
    artists: (item.artists || []).map((a) => a.name).join(', '),
    album: item.album?.name || '',
    albumArtUrl: item.album?.images?.[0]?.url || item.album?.images?.[1]?.url || null,
    durationMs: item.duration_ms || 0,
    explicit: Boolean(item.explicit),
    externalUrl: item.external_urls?.spotify || `https://open.spotify.com/track/${item.id}`,
  };
}

export async function getChannelSpotifyQueue(env, channelId) {
  const data = await spotifyFetch(env, channelId, '/me/player/queue');
  const mapTrack = (item) =>
    item && item.type === 'track'
      ? {
          id: item.id,
          name: item.name,
          artists: (item.artists || []).map((a) => a.name).join(', '),
        }
      : null;

  return {
    currentlyPlaying: mapTrack(data?.currently_playing),
    queue: (data?.queue || []).map(mapTrack).filter(Boolean),
  };
}

export async function addTrackToChannelQueue(env, channelId, trackUri, deviceId = null) {
  const params = new URLSearchParams({ uri: trackUri });
  if (deviceId) params.set('device_id', deviceId);
  await spotifyFetch(env, channelId, `/me/player/queue?${params.toString()}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
}

export async function skipChannelTrack(env, channelId, deviceId = null) {
  const params = deviceId ? `?${new URLSearchParams({ device_id: deviceId }).toString()}` : '';
  await spotifyFetch(env, channelId, `/me/player/next${params}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
}

export async function getChannelSpotifyStatus(env, channelId) {
  const creds = await getChannelSpotifyCredentials(env, channelId);
  const row = await env.DB.prepare(
    'SELECT expires_at, scope, spotify_user_id, spotify_display_name FROM spotify_tokens WHERE channel_id = ?'
  )
    .bind(channelId)
    .first();

  if (!row) {
    return {
      connected: false,
      usingCustomApp: creds.isCustom,
      customClientId: creds.isCustom ? creds.clientId : null,
      user: null,
      activeDevice: null,
      devices: [],
    };
  }

  let devices = [];
  let activeDevice = null;
  let apiReachable = true;
  let lastError = null;

  try {
    devices = await getChannelDevices(env, channelId);
    activeDevice = devices.find((d) => d.is_active) || devices[0] || null;
  } catch (err) {
    apiReachable = false;
    lastError = err.message;
  }

  return {
    connected: true,
    usingCustomApp: creds.isCustom,
    customClientId: creds.isCustom ? creds.clientId : null,
    apiReachable,
    user: { id: row.spotify_user_id, displayName: row.spotify_display_name },
    activeDevice,
    devices,
    lastError,
  };
}

