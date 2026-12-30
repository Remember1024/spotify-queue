-- First Redeemer Overlay integration (merged from REMEMBER-Redeem-Overlay)

CREATE TABLE IF NOT EXISTS first_redeemer_settings (
  channel_id TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 1,
  legacy_overlay_token TEXT UNIQUE,
  eventsub_active INTEGER NOT NULL DEFAULT 0,
  badge_text TEXT NOT NULL DEFAULT '👑 1ST REDEEMER',
  badge_color TEXT NOT NULL DEFAULT '#fbbf24',
  badge_bg_color TEXT NOT NULL DEFAULT 'rgba(245, 158, 11, 0.22)',
  font_family TEXT NOT NULL DEFAULT 'Kanit',
  font_size_scale REAL NOT NULL DEFAULT 1.0,
  viewer_color TEXT NOT NULL DEFAULT '#ffffff',
  at_color TEXT NOT NULL DEFAULT '#fbbf24',
  hash_color TEXT NOT NULL DEFAULT '#c4b5fd',
  reward_color TEXT NOT NULL DEFAULT '#ffffff',
  text_border_enabled INTEGER NOT NULL DEFAULT 0,
  text_border_color TEXT NOT NULL DEFAULT '#000000',
  text_border_width TEXT NOT NULL DEFAULT '2px',
  border_enabled INTEGER NOT NULL DEFAULT 1,
  bloom_enabled INTEGER NOT NULL DEFAULT 1,
  shadow_enabled INTEGER NOT NULL DEFAULT 1,
  card_shadow_color TEXT NOT NULL DEFAULT '#000000',
  reward_prefix TEXT NOT NULL DEFAULT '#',
  reward_text_mode TEXT NOT NULL DEFAULT 'twitch',
  custom_reward_text TEXT NOT NULL DEFAULT '👑 1ST REDEEMER',
  card_theme TEXT NOT NULL DEFAULT 'purple',
  card_bg_color TEXT NOT NULL DEFAULT '#1c1030',
  card_bg_opacity REAL NOT NULL DEFAULT 0.94,
  card_border_color TEXT NOT NULL DEFAULT '#c4b5fd',
  card_border_text TEXT NOT NULL DEFAULT '',
  card_border_text_gap INTEGER NOT NULL DEFAULT 16,
  card_border_text_bloom INTEGER NOT NULL DEFAULT 1,
  card_border_text_color TEXT NOT NULL DEFAULT '#c4b5fd',
  card_border_bloom INTEGER NOT NULL DEFAULT 0,
  card_glow_color TEXT NOT NULL DEFAULT '#a855f7',
  card_radius TEXT NOT NULL DEFAULT '16px',
  whitelist_words TEXT NOT NULL DEFAULT '[]',
  sound_enabled INTEGER NOT NULL DEFAULT 1,
  custom_sound_data TEXT NOT NULL DEFAULT '',
  sound_volume REAL NOT NULL DEFAULT 0.7,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (channel_id) REFERENCES channels(twitch_user_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_fr_legacy_token ON first_redeemer_settings(legacy_overlay_token);

CREATE TABLE IF NOT EXISTS first_redeemer_sessions (
  channel_id TEXT PRIMARY KEY,
  session_id TEXT,
  is_streaming INTEGER NOT NULL DEFAULT 0,
  stream_started_at TEXT,
  latest_redemption TEXT,
  redemption_count INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (channel_id) REFERENCES channels(twitch_user_id) ON DELETE CASCADE
);

