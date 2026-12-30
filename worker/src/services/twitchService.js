import { decryptText, encryptText, randomHex } from '../utils/crypto.js';

const TWITCH_AUTH_BASE = 'https://id.twitch.tv/oauth2';
const TWITCH_HELIX_BASE = 'https://api.twitch.tv/helix';

export const TWITCH_SCOPES = [
  'channel:read:redemptions',
  'channel:manage:redemptions',
];

export function getTwitchAuthUrl(env, state) {
  const redirectUri = `${env.APP_BASE_URL}/api/auth/twitch/callback`;
  const params = new URLSearchParams({
    client_id: env.TWITCH_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: TWITCH_SCOPES.join(' '),
    state,
  });
  return `${TWITCH_AUTH_BASE}/authorize?${params.toString()}`;
}

export async function exchangeTwitchCode(env, code) {
  const redirectUri = `${env.APP_BASE_URL}/api/auth/twitch/callback`;
  const body = new URLSearchParams({
    client_id: env.TWITCH_CLIENT_ID,
    client_secret: env.TWITCH_CLIENT_SECRET,
    code,
    grant_type: 'authorization_code',
    redirect_uri: redirectUri,
  });

  const res = await fetch(`${TWITCH_AUTH_BASE}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || 'Twitch OAuth token exchange failed');
  }

  const userRes = await fetch(`${TWITCH_HELIX_BASE}/users`, {
    headers: {
      Authorization: `Bearer ${data.access_token}`,
      'Client-Id': env.TWITCH_CLIENT_ID,
    },
  });
  const userJson = await userRes.json();
  const user = userJson?.data?.[0];
  if (!user) {
    throw new Error('Failed to fetch Twitch user profile');
  }

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || null,
    expiresIn: data.expires_in || 14400,
    user: {
      id: user.id,
      login: user.login.toLowerCase(),
      displayName: user.display_name,
      avatarUrl: user.profile_image_url,
    },
  };
}

export async function upsertChannelFromTwitchLogin(env, oauthResult) {
  const db = env.DB;
  const { accessToken, refreshToken, expiresIn, user } = oauthResult;
  const now = Date.now();
  const expiresAt = now + Math.max(60, expiresIn - 120) * 1000;

  const accessEnc = await encryptText(accessToken, env.SESSION_SECRET);
  const refreshEnc = refreshToken ? await encryptText(refreshToken, env.SESSION_SECRET) : null;
  const existing = await db
    .prepare('SELECT overlay_token FROM channels WHERE twitch_user_id = ?')
    .bind(user.id)
    .first();

  const overlayToken = existing?.overlay_token || randomHex(16);

  await db
    .prepare(
      `INSERT INTO channels (
        twitch_user_id, twitch_login, twitch_display_name, twitch_avatar_url,
        twitch_access_token_enc, twitch_refresh_token_enc, twitch_token_expires_at,
        overlay_token, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(twitch_user_id) DO UPDATE SET
        twitch_login = excluded.twitch_login,
        twitch_display_name = excluded.twitch_display_name,
        twitch_avatar_url = excluded.twitch_avatar_url,
        twitch_access_token_enc = excluded.twitch_access_token_enc,
        twitch_refresh_token_enc = COALESCE(excluded.twitch_refresh_token_enc, channels.twitch_refresh_token_enc),
        twitch_token_expires_at = excluded.twitch_token_expires_at,
        updated_at = excluded.updated_at`
    )
    .bind(
      user.id,
      user.login,
      user.displayName,
      user.avatarUrl,
      accessEnc,
      refreshEnc,
      expiresAt,
      overlayToken,
      now,
      now
    )
    .run();

  await db
    .prepare('INSERT OR IGNORE INTO channel_settings (channel_id, updated_at) VALUES (?, ?)')
    .bind(user.id, now)
    .run();

  return db.prepare('SELECT * FROM channels WHERE twitch_user_id = ?').bind(user.id).first();
}

export async function getValidTwitchUserToken(env, channelId) {
  const row = await env.DB.prepare(
    'SELECT twitch_access_token_enc, twitch_refresh_token_enc, twitch_token_expires_at FROM channels WHERE twitch_user_id = ?'
  )
    .bind(channelId)
    .first();

  if (!row) throw new Error('Channel not found');

  if (row.twitch_token_expires_at && Date.now() < row.twitch_token_expires_at) {
    return decryptText(row.twitch_access_token_enc, env.SESSION_SECRET);
  }

  if (!row.twitch_refresh_token_enc) {
    return decryptText(row.twitch_access_token_enc, env.SESSION_SECRET);
  }

  const refreshToken = await decryptText(row.twitch_refresh_token_enc, env.SESSION_SECRET);
  const body = new URLSearchParams({
    client_id: env.TWITCH_CLIENT_ID,
    client_secret: env.TWITCH_CLIENT_SECRET,
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
  });

  const res = await fetch(`${TWITCH_AUTH_BASE}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || 'Failed to refresh Twitch token');
  }

  const accessEnc = await encryptText(data.access_token, env.SESSION_SECRET);
  const newRefreshEnc = data.refresh_token
    ? await encryptText(data.refresh_token, env.SESSION_SECRET)
    : row.twitch_refresh_token_enc;
  const expiresAt = Date.now() + Math.max(60, (data.expires_in || 14400) - 120) * 1000;

  await env.DB.prepare(
    `UPDATE channels
     SET twitch_access_token_enc = ?, twitch_refresh_token_enc = ?, twitch_token_expires_at = ?, updated_at = ?
     WHERE twitch_user_id = ?`
  )
    .bind(accessEnc, newRefreshEnc, expiresAt, Date.now(), channelId)
    .run();

  return data.access_token;
}

export async function getTwitchAppAccessToken(env) {
  const body = new URLSearchParams({
    client_id: env.TWITCH_CLIENT_ID,
    client_secret: env.TWITCH_CLIENT_SECRET,
    grant_type: 'client_credentials',
  });
  const res = await fetch(`${TWITCH_AUTH_BASE}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || 'Failed to obtain Twitch app access token');
  }
  return data.access_token;
}

export async function listCustomRewards(env, channelId) {
  const token = await getValidTwitchUserToken(env, channelId);
  const res = await fetch(
    `${TWITCH_HELIX_BASE}/channel_points/custom_rewards?broadcaster_id=${encodeURIComponent(channelId)}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        'Client-Id': env.TWITCH_CLIENT_ID,
      },
    }
  );
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || 'Unable to list Channel Point rewards (requires Twitch Affiliate/Partner)');
  }
  return data.data || [];
}

export async function createSongRequestReward(env, channelId, { title = 'Song Request (Spotify)', cost = 500 }) {
  const token = await getValidTwitchUserToken(env, channelId);
  const res = await fetch(
    `${TWITCH_HELIX_BASE}/channel_points/custom_rewards?broadcaster_id=${encodeURIComponent(channelId)}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Client-Id': env.TWITCH_CLIENT_ID,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title,
        cost: Number(cost) || 500,
        prompt: 'Paste a Spotify track URL (https://open.spotify.com/track/...)',
        is_user_input_required: true,
        is_enabled: true,
      }),
    }
  );
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || 'Failed to create Channel Point reward');
  }
  return data.data?.[0];
}

export async function updateRedemptionStatus(env, channelId, rewardId, redemptionId, status) {
  if (!rewardId || !redemptionId) return;
  try {
    const token = await getValidTwitchUserToken(env, channelId);
    await fetch(
      `${TWITCH_HELIX_BASE}/channel_points/custom_rewards/redemptions?broadcaster_id=${encodeURIComponent(
        channelId
      )}&reward_id=${encodeURIComponent(rewardId)}&id=${encodeURIComponent(redemptionId)}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Client-Id': env.TWITCH_CLIENT_ID,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ status }), // 'FULFILLED' or 'CANCELED'
      }
    );
  } catch (err) {
    console.error('[Twitch] Failed to update redemption status:', err.message);
  }
}

export async function subscribeChannelPointsEventSub(env, channelId, rewardId = null) {
  const appToken = await getTwitchAppAccessToken(env);
  const callbackUrl = `${env.APP_BASE_URL}/api/twitch/eventsub`;

  const condition = { broadcaster_user_id: channelId };
  if (rewardId) condition.reward_id = rewardId;

  const res = await fetch(`${TWITCH_HELIX_BASE}/eventsub/subscriptions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${appToken}`,
      'Client-Id': env.TWITCH_CLIENT_ID,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      type: 'channel.channel_points_custom_reward_redemption.add',
      version: '1',
      condition,
      transport: {
        method: 'webhook',
        callback: callbackUrl,
        secret: env.TWITCH_EVENTSUB_SECRET,
      },
    }),
  });

  const data = await res.json();
  if (!res.ok) {
    // 409 means subscription already exists
    if (res.status === 409) {
      return { alreadyExists: true };
    }
    throw new Error(data.message || 'Failed to subscribe to Twitch EventSub');
  }
  return data.data?.[0] || null;
}

export async function deleteEventSubSubscription(env, subscriptionId) {
  if (!subscriptionId) return;
  try {
    const appToken = await getTwitchAppAccessToken(env);
    await fetch(`${TWITCH_HELIX_BASE}/eventsub/subscriptions?id=${encodeURIComponent(subscriptionId)}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${appToken}`,
        'Client-Id': env.TWITCH_CLIENT_ID,
      },
    });
  } catch {
    // ignore cleanup error
  }
}

export async function subscribeFirstRedeemerEventSub(env, channelId) {
  const appToken = await getTwitchAppAccessToken(env);
  const callbackUrl = `${env.APP_BASE_URL}/api/twitch/eventsub`;

  const types = [
    'channel.channel_points_custom_reward_redemption.add',
    'stream.online',
    'stream.offline',
  ];

  const results = [];
  for (const type of types) {
    const res = await fetch(`${TWITCH_HELIX_BASE}/eventsub/subscriptions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${appToken}`,
        'Client-Id': env.TWITCH_CLIENT_ID,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        type,
        version: '1',
        condition: { broadcaster_user_id: channelId },
        transport: {
          method: 'webhook',
          callback: callbackUrl,
          secret: env.TWITCH_EVENTSUB_SECRET,
        },
      }),
    });
    const data = await res.json().catch(() => ({}));
    results.push({
      type,
      ok: res.ok || res.status === 409,
      status: res.status,
      error: res.ok || res.status === 409 ? null : data.message || 'Subscription failed',
    });
  }
  return results;
}

