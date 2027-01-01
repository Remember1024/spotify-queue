export const DEFAULT_FIRST_REDEEMER_SETTINGS = {
  enabled: true,
  legacyOverlayToken: null,
  eventsubActive: false,
  badgeText: '👑 1ST REDEEMER',
  badgeColor: '#fbbf24',
  badgeBgColor: 'rgba(245, 158, 11, 0.22)',
  fontFamily: 'Kanit',
  fontSizeScale: 1.0,
  viewerColor: '#ffffff',
  atColor: '#fbbf24',
  hashColor: '#c4b5fd',
  rewardColor: '#ffffff',
  textBorderEnabled: false,
  textBorderColor: '#000000',
  textBorderWidth: '2px',
  borderEnabled: true,
  bloomEnabled: true,
  shadowEnabled: true,
  cardShadowColor: '#000000',
  rewardPrefix: '#',
  rewardTextMode: 'twitch',
  customRewardText: '👑 1ST REDEEMER',
  cardTheme: 'purple',
  cardBgColor: '#1c1030',
  cardBgOpacity: 0.94,
  cardBorderColor: '#c4b5fd',
  cardBorderText: '',
  cardBorderTextGap: 16,
  cardBorderTextBloom: true,
  cardBorderTextColor: '#c4b5fd',
  cardBorderBloom: false,
  cardGlowColor: '#a855f7',
  cardRadius: '16px',
  whitelistWords: [],
  soundEnabled: true,
  customSoundData: '',
  soundVolume: 0.7,
};

function rowToSettings(row) {
  if (!row) return { ...DEFAULT_FIRST_REDEEMER_SETTINGS };
  let whitelistWords = [];
  try {
    whitelistWords = JSON.parse(row.whitelist_words || '[]');
  } catch {
    whitelistWords = [];
  }
  return {
    enabled: Boolean(row.enabled ?? 1),
    legacyOverlayToken: row.legacy_overlay_token || null,
    eventsubActive: Boolean(row.eventsub_active),
    badgeText: row.badge_text || '👑 1ST REDEEMER',
    badgeColor: row.badge_color || '#fbbf24',
    badgeBgColor: row.badge_bg_color || 'rgba(245, 158, 11, 0.22)',
    fontFamily: row.font_family || 'Kanit',
    fontSizeScale: Number(row.font_size_scale ?? 1.0),
    viewerColor: row.viewer_color || '#ffffff',
    atColor: row.at_color || row.badge_color || '#fbbf24',
    hashColor: row.hash_color || row.card_border_color || '#c4b5fd',
    rewardColor: row.reward_color || '#ffffff',
    textBorderEnabled: Boolean(row.text_border_enabled),
    textBorderColor: row.text_border_color || '#000000',
    textBorderWidth: row.text_border_width || '2px',
    borderEnabled: row.border_enabled !== null && row.border_enabled !== undefined ? Boolean(row.border_enabled) : true,
    bloomEnabled: row.bloom_enabled !== null && row.bloom_enabled !== undefined ? Boolean(row.bloom_enabled) : true,
    shadowEnabled: row.shadow_enabled !== null && row.shadow_enabled !== undefined ? Boolean(row.shadow_enabled) : true,
    cardShadowColor: row.card_shadow_color || '#000000',
    rewardPrefix: row.reward_prefix !== undefined && row.reward_prefix !== null ? row.reward_prefix : '#',
    rewardTextMode: row.reward_text_mode || 'twitch',
    customRewardText: row.custom_reward_text || row.badge_text || '👑 1ST REDEEMER',
    cardTheme: row.card_theme || 'purple',
    cardBgColor: row.card_bg_color || '#1c1030',
    cardBgOpacity: row.card_bg_opacity !== null && row.card_bg_opacity !== undefined ? Number(row.card_bg_opacity) : 0.94,
    cardBorderColor: row.card_border_color || '#c4b5fd',
    cardBorderText: row.card_border_text || '',
    cardBorderTextGap: row.card_border_text_gap !== null && row.card_border_text_gap !== undefined ? Number(row.card_border_text_gap) : 16,
    cardBorderTextBloom: row.card_border_text_bloom !== null && row.card_border_text_bloom !== undefined ? Boolean(row.card_border_text_bloom) : true,
    cardBorderTextColor: row.card_border_text_color || row.card_border_color || '#c4b5fd',
    cardBorderBloom: Boolean(row.card_border_bloom),
    cardGlowColor: row.card_glow_color || '#a855f7',
    cardRadius: row.card_radius || '16px',
    whitelistWords,
    soundEnabled: row.sound_enabled !== null && row.sound_enabled !== undefined ? Boolean(row.sound_enabled) : true,
    customSoundData: row.custom_sound_data || '',
    soundVolume: row.sound_volume !== null && row.sound_volume !== undefined ? Number(row.sound_volume) : 0.7,
  };
}

function rowToSession(row) {
  if (!row) {
    return {
      isStreaming: false,
      sessionId: null,
      streamStartedAt: null,
      latestRedemption: null,
      redemptionCount: 0,
    };
  }
  let latestRedemption = null;
  try {
    latestRedemption = row.latest_redemption ? JSON.parse(row.latest_redemption) : null;
  } catch {
    latestRedemption = null;
  }
  return {
    isStreaming: Boolean(row.is_streaming),
    sessionId: row.session_id || null,
    streamStartedAt: row.stream_started_at || null,
    latestRedemption,
    redemptionCount: Number(row.redemption_count || 0),
  };
}

export async function getFirstRedeemerSettings(db, channelId) {
  const row = await db
    .prepare('SELECT * FROM first_redeemer_settings WHERE channel_id = ?')
    .bind(channelId)
    .first();
  if (!row) {
    await db
      .prepare('INSERT OR IGNORE INTO first_redeemer_settings (channel_id, updated_at) VALUES (?, ?)')
      .bind(channelId, Date.now())
      .run();
    return { ...DEFAULT_FIRST_REDEEMER_SETTINGS };
  }
  return rowToSettings(row);
}

export async function updateFirstRedeemerSettings(db, channelId, updates) {
  const current = await getFirstRedeemerSettings(db, channelId);
  const next = { ...current, ...updates };
  const whitelistJson = JSON.stringify(Array.isArray(next.whitelistWords) ? next.whitelistWords : []);
  const soundVol = Math.min(1, Math.max(0, Number(next.soundVolume ?? 0.7)));

  await db
    .prepare(
      `INSERT INTO first_redeemer_settings (
        channel_id, enabled, legacy_overlay_token, eventsub_active,
        badge_text, badge_color, badge_bg_color, font_family, font_size_scale,
        viewer_color, at_color, hash_color, reward_color,
        text_border_enabled, text_border_color, text_border_width,
        border_enabled, bloom_enabled, shadow_enabled, card_shadow_color,
        reward_prefix, reward_text_mode, custom_reward_text,
        card_theme, card_bg_color, card_bg_opacity, card_border_color,
        card_border_text, card_border_text_gap, card_border_text_bloom,
        card_border_text_color, card_border_bloom, card_glow_color, card_radius,
        whitelist_words, sound_enabled, custom_sound_data, sound_volume, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(channel_id) DO UPDATE SET
        enabled = excluded.enabled,
        eventsub_active = excluded.eventsub_active,
        badge_text = excluded.badge_text,
        badge_color = excluded.badge_color,
        badge_bg_color = excluded.badge_bg_color,
        font_family = excluded.font_family,
        font_size_scale = excluded.font_size_scale,
        viewer_color = excluded.viewer_color,
        at_color = excluded.at_color,
        hash_color = excluded.hash_color,
        reward_color = excluded.reward_color,
        text_border_enabled = excluded.text_border_enabled,
        text_border_color = excluded.text_border_color,
        text_border_width = excluded.text_border_width,
        border_enabled = excluded.border_enabled,
        bloom_enabled = excluded.bloom_enabled,
        shadow_enabled = excluded.shadow_enabled,
        card_shadow_color = excluded.card_shadow_color,
        reward_prefix = excluded.reward_prefix,
        reward_text_mode = excluded.reward_text_mode,
        custom_reward_text = excluded.custom_reward_text,
        card_theme = excluded.card_theme,
        card_bg_color = excluded.card_bg_color,
        card_bg_opacity = excluded.card_bg_opacity,
        card_border_color = excluded.card_border_color,
        card_border_text = excluded.card_border_text,
        card_border_text_gap = excluded.card_border_text_gap,
        card_border_text_bloom = excluded.card_border_text_bloom,
        card_border_text_color = excluded.card_border_text_color,
        card_border_bloom = excluded.card_border_bloom,
        card_glow_color = excluded.card_glow_color,
        card_radius = excluded.card_radius,
        whitelist_words = excluded.whitelist_words,
        sound_enabled = excluded.sound_enabled,
        custom_sound_data = excluded.custom_sound_data,
        sound_volume = excluded.sound_volume,
        updated_at = excluded.updated_at`
    )
    .bind(
      channelId,
      next.enabled ? 1 : 0,
      next.legacyOverlayToken || null,
      next.eventsubActive ? 1 : 0,
      next.badgeText,
      next.badgeColor,
      next.badgeBgColor,
      next.fontFamily,
      Number(next.fontSizeScale ?? 1.0),
      next.viewerColor,
      next.atColor,
      next.hashColor,
      next.rewardColor,
      next.textBorderEnabled ? 1 : 0,
      next.textBorderColor,
      next.textBorderWidth,
      next.borderEnabled ? 1 : 0,
      next.bloomEnabled ? 1 : 0,
      next.shadowEnabled ? 1 : 0,
      next.cardShadowColor,
      next.rewardPrefix,
      next.rewardTextMode,
      next.customRewardText,
      next.cardTheme,
      next.cardBgColor,
      Number(next.cardBgOpacity ?? 0.94),
      next.cardBorderColor,
      next.cardBorderText,
      Number(next.cardBorderTextGap ?? 16),
      next.cardBorderTextBloom ? 1 : 0,
      next.cardBorderTextColor,
      next.cardBorderBloom ? 1 : 0,
      next.cardGlowColor,
      next.cardRadius,
      whitelistJson,
      next.soundEnabled ? 1 : 0,
      next.customSoundData || '',
      soundVol,
      Date.now()
    )
    .run();

  return getFirstRedeemerSettings(db, channelId);
}

export async function getFirstRedeemerSession(db, channelId) {
  const row = await db
    .prepare('SELECT * FROM first_redeemer_sessions WHERE channel_id = ?')
    .bind(channelId)
    .first();
  return rowToSession(row);
}

export async function setLatestFirstRedemption(db, channelId, redemption) {
  const current = await getFirstRedeemerSession(db, channelId);
  const nextCount = (current.redemptionCount || 0) + 1;
  const formatted = {
    id: String(redemption.id || `redemption_${Date.now()}`),
    rewardId: String(redemption.rewardId || ''),
    rewardTitle: String(redemption.rewardTitle || 'Reward'),
    userId: String(redemption.userId || ''),
    userName: String(redemption.userName || 'Viewer'),
    displayName: String(redemption.displayName || redemption.userName || 'Viewer'),
    userInput: String(redemption.userInput || ''),
    redeemedAt: redemption.redeemedAt || new Date().toISOString(),
    isTest: Boolean(redemption.isTest),
    isFirst: nextCount === 1,
    order: nextCount,
  };

  await db
    .prepare(
      `INSERT INTO first_redeemer_sessions (
        channel_id, session_id, is_streaming, stream_started_at, latest_redemption, redemption_count, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(channel_id) DO UPDATE SET
        latest_redemption = excluded.latest_redemption,
        redemption_count = excluded.redemption_count,
        updated_at = excluded.updated_at`
    )
    .bind(
      channelId,
      current.sessionId || `stream_${Date.now()}`,
      current.isStreaming ? 1 : 0,
      current.streamStartedAt || new Date().toISOString(),
      JSON.stringify(formatted),
      nextCount,
      Date.now()
    )
    .run();

  return formatted;
}

export async function handleFirstRedeemerRedemption(db, event) {
  const channelId = event?.broadcaster_user_id;
  if (!channelId) return { ignored: true };

  const settings = await getFirstRedeemerSettings(db, channelId);
  if (!settings.enabled) return { ignored: true, reason: 'First redeemer disabled' };

  const whitelist = settings.whitelistWords || [];
  const rewardTitle = String(event.reward?.title || '').trim();
  const cleanReward = rewardTitle.toLowerCase();

  const isAllowed =
    whitelist.length === 0 ||
    whitelist.some((w) => {
      const cleanW = String(w).trim().toLowerCase();
      return cleanW && (cleanReward === cleanW || cleanReward.includes(cleanW) || cleanW.includes(cleanReward));
    });

  if (!isAllowed) {
    return { ignored: true, reason: 'Not in whitelist' };
  }

  // Keep only the 1st redeemer per stream session (or replace if test/manual reset)
  const session = await getFirstRedeemerSession(db, channelId);
  if (session.latestRedemption && !session.latestRedemption.isTest) {
    return { ignored: true, reason: 'Already has 1st redeemer for this stream' };
  }

  const formatted = await setLatestFirstRedemption(db, channelId, {
    id: event.id,
    rewardId: event.reward?.id,
    rewardTitle,
    userId: event.user_id,
    userName: event.user_login,
    displayName: event.user_name || event.user_login,
    userInput: event.user_input || '',
    redeemedAt: event.redeemed_at || new Date().toISOString(),
    isTest: false,
  });

  // Record user log for First Redeemer counts & leaderboard
  await db
    .prepare(
      `INSERT INTO first_redeemer_logs (
        channel_id, user_id, user_login, display_name, reward_id, reward_title, session_id, redeemed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      channelId,
      String(event.user_id || ''),
      String(event.user_login || '').toLowerCase(),
      String(event.user_name || event.user_login || 'Viewer'),
      String(event.reward?.id || ''),
      rewardTitle,
      session.sessionId || null,
      Date.now()
    )
    .run();

  return { ok: true, redemption: formatted };
}

export async function getFirstRedeemerStats(db, channelId) {
  const leaderboardRes = await db
    .prepare(
      `SELECT user_login, MAX(display_name) AS display_name, COUNT(*) AS redeem_count, MAX(redeemed_at) AS last_redeemed_at
       FROM first_redeemer_logs
       WHERE channel_id = ?
       GROUP BY user_login
       ORDER BY redeem_count DESC, last_redeemed_at DESC
       LIMIT 25`
    )
    .bind(channelId)
    .all();

  const recentRes = await db
    .prepare(
      `SELECT id, user_login, display_name, reward_title, redeemed_at
       FROM first_redeemer_logs
       WHERE channel_id = ?
       ORDER BY id DESC
       LIMIT 30`
    )
    .bind(channelId)
    .all();

  return {
    leaderboard: leaderboardRes.results || [],
    recentLogs: recentRes.results || [],
  };
}

export async function handleStreamOnline(db, channelId) {
  if (!channelId) return;
  const current = await getFirstRedeemerSession(db, channelId);
  const recentRedeemAgeMs = current.latestRedemption
    ? Date.now() - new Date(current.latestRedemption.redeemedAt || Date.now()).getTime()
    : Infinity;
  const preserveRecent = Boolean(current.latestRedemption && recentRedeemAgeMs < 10 * 60 * 1000);

  await db
    .prepare(
      `INSERT INTO first_redeemer_sessions (
        channel_id, session_id, is_streaming, stream_started_at, latest_redemption, redemption_count, updated_at
      ) VALUES (?, ?, 1, ?, ?, ?, ?)
      ON CONFLICT(channel_id) DO UPDATE SET
        session_id = excluded.session_id,
        is_streaming = 1,
        stream_started_at = excluded.stream_started_at,
        latest_redemption = excluded.latest_redemption,
        redemption_count = excluded.redemption_count,
        updated_at = excluded.updated_at`
    )
    .bind(
      channelId,
      `stream_${Date.now()}`,
      new Date().toISOString(),
      preserveRecent ? JSON.stringify(current.latestRedemption) : null,
      preserveRecent ? current.redemptionCount : 0,
      Date.now()
    )
    .run();
}

export async function handleStreamOffline(db, channelId) {
  if (!channelId) return;
  await db
    .prepare(
      `INSERT INTO first_redeemer_sessions (
        channel_id, session_id, is_streaming, stream_started_at, latest_redemption, redemption_count, updated_at
      ) VALUES (?, NULL, 0, NULL, NULL, 0, ?)
      ON CONFLICT(channel_id) DO UPDATE SET
        is_streaming = 0,
        latest_redemption = NULL,
        redemption_count = 0,
        updated_at = excluded.updated_at`
    )
    .bind(channelId, Date.now())
    .run();
}

export async function resetFirstRedeemerOverlay(db, channelId) {
  await db
    .prepare(
      `INSERT INTO first_redeemer_sessions (
        channel_id, is_streaming, latest_redemption, redemption_count, updated_at
      ) VALUES (?, 0, NULL, 0, ?)
      ON CONFLICT(channel_id) DO UPDATE SET
        latest_redemption = NULL,
        redemption_count = 0,
        updated_at = excluded.updated_at`
    )
    .bind(channelId, Date.now())
    .run();
}

export async function getFirstRedeemerOverlayDataByToken(db, token) {
  if (!token) return null;

  // Match either main overlay_token OR migrated legacy_overlay_token (usr_...)
  let channel = await db
    .prepare('SELECT twitch_user_id, twitch_display_name FROM channels WHERE overlay_token = ?')
    .bind(token)
    .first();

  if (!channel) {
    const legacyRow = await db
      .prepare('SELECT channel_id FROM first_redeemer_settings WHERE legacy_overlay_token = ?')
      .bind(token)
      .first();
    if (legacyRow) {
      channel = await db
        .prepare('SELECT twitch_user_id, twitch_display_name FROM channels WHERE twitch_user_id = ?')
        .bind(legacyRow.channel_id)
        .first();
    }
  }

  if (!channel) return null;

  const settings = await getFirstRedeemerSettings(db, channel.twitch_user_id);
  const session = await getFirstRedeemerSession(db, channel.twitch_user_id);

  return {
    user: {
      displayName: channel.twitch_display_name,
      ...settings,
    },
    session,
  };
}

