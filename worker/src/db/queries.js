export const DEFAULT_SETTINGS = {
  requests_enabled: true,
  channel_points_enabled: true,
  auto_refund_on_error: true,
  max_requests_per_user: 1,
  user_cooldown_seconds: 30,
  prevent_duplicates: true,
  max_pending_requests: 25,
  mod_bypass_limits: true,
  skip_vote_threshold: 3,
  allow_explicit: true,
  overlay_show_next: true,
  overlay_next_count: 1,
  overlay_preset: 'modern',
  fossabot_enabled: true,
  allowed_provider: 'both',
  last_event_at: null,
};

function rowToSettings(row) {
  if (!row) return { ...DEFAULT_SETTINGS };
  return {
    requests_enabled: Boolean(row.requests_enabled),
    channel_points_enabled: Boolean(row.channel_points_enabled),
    auto_refund_on_error: Boolean(row.auto_refund_on_error),
    max_requests_per_user: Number(row.max_requests_per_user ?? 1),
    user_cooldown_seconds: Number(row.user_cooldown_seconds ?? 30),
    prevent_duplicates: Boolean(row.prevent_duplicates),
    max_pending_requests: Number(row.max_pending_requests ?? 25),
    mod_bypass_limits: Boolean(row.mod_bypass_limits),
    skip_vote_threshold: Number(row.skip_vote_threshold ?? 3),
    allow_explicit: Boolean(row.allow_explicit),
    overlay_show_next: Boolean(row.overlay_show_next),
    overlay_next_count: Number(row.overlay_next_count ?? 1),
    overlay_preset: row.overlay_preset || 'modern',
    fossabot_enabled: Boolean(row.fossabot_enabled),
    allowed_provider: row.allowed_provider || 'both',
    last_event_at: row.last_event_at || null,
  };
}

export async function getChannelSettings(db, channelId) {
  const row = await db
    .prepare('SELECT * FROM channel_settings WHERE channel_id = ?')
    .bind(channelId)
    .first();
  if (!row) {
    await db
      .prepare('INSERT OR IGNORE INTO channel_settings (channel_id, updated_at) VALUES (?, ?)')
      .bind(channelId, Date.now())
      .run();
    return { ...DEFAULT_SETTINGS };
  }
  return rowToSettings(row);
}

export async function updateChannelSettings(db, channelId, updates) {
  const current = await getChannelSettings(db, channelId);
  const next = { ...current, ...updates };

  await db
    .prepare(
      `INSERT INTO channel_settings (
        channel_id, requests_enabled, channel_points_enabled, auto_refund_on_error,
        max_requests_per_user, user_cooldown_seconds, prevent_duplicates, max_pending_requests,
        mod_bypass_limits, skip_vote_threshold, allow_explicit, overlay_show_next, overlay_next_count, overlay_preset,
        fossabot_enabled, allowed_provider, last_event_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(channel_id) DO UPDATE SET
        requests_enabled = excluded.requests_enabled,
        channel_points_enabled = excluded.channel_points_enabled,
        auto_refund_on_error = excluded.auto_refund_on_error,
        max_requests_per_user = excluded.max_requests_per_user,
        user_cooldown_seconds = excluded.user_cooldown_seconds,
        prevent_duplicates = excluded.prevent_duplicates,
        max_pending_requests = excluded.max_pending_requests,
        mod_bypass_limits = excluded.mod_bypass_limits,
        skip_vote_threshold = excluded.skip_vote_threshold,
        allow_explicit = excluded.allow_explicit,
        overlay_show_next = excluded.overlay_show_next,
        overlay_next_count = excluded.overlay_next_count,
        overlay_preset = excluded.overlay_preset,
        fossabot_enabled = excluded.fossabot_enabled,
        allowed_provider = excluded.allowed_provider,
        last_event_at = COALESCE(excluded.last_event_at, channel_settings.last_event_at),
        updated_at = excluded.updated_at`
    )
    .bind(
      channelId,
      next.requests_enabled ? 1 : 0,
      next.channel_points_enabled ? 1 : 0,
      next.auto_refund_on_error ? 1 : 0,
      next.max_requests_per_user,
      next.user_cooldown_seconds,
      next.prevent_duplicates ? 1 : 0,
      next.max_pending_requests,
      next.mod_bypass_limits ? 1 : 0,
      next.skip_vote_threshold,
      next.allow_explicit ? 1 : 0,
      next.overlay_show_next ? 1 : 0,
      Math.min(Math.max(0, Number(next.overlay_next_count ?? 1)), 4),
      next.overlay_preset || 'modern',
      next.fossabot_enabled ? 1 : 0,
      next.allowed_provider || 'both',
      next.last_event_at || null,
      Date.now()
    )
    .run();

  return getChannelSettings(db, channelId);
}

export async function getChannelById(db, channelId) {
  return db.prepare('SELECT * FROM channels WHERE twitch_user_id = ?').bind(channelId).first();
}

export async function getChannelByLogin(db, login) {
  return db
    .prepare('SELECT * FROM channels WHERE twitch_login = ?')
    .bind(String(login || '').toLowerCase())
    .first();
}

export async function getChannelByOverlayToken(db, token) {
  return db.prepare('SELECT * FROM channels WHERE overlay_token = ?').bind(token).first();
}

