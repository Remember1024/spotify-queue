-- Multi-tenant schema for Twitch Channel Points + Fossabot Spotify Song Requests

CREATE TABLE IF NOT EXISTS channels (
  twitch_user_id TEXT PRIMARY KEY,
  twitch_login TEXT NOT NULL UNIQUE,
  twitch_display_name TEXT NOT NULL,
  twitch_avatar_url TEXT,
  twitch_access_token_enc TEXT NOT NULL,
  twitch_refresh_token_enc TEXT,
  twitch_token_expires_at INTEGER,
  reward_id TEXT,
  reward_title TEXT,
  eventsub_subscription_id TEXT,
  overlay_token TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_channels_login ON channels(twitch_login);
CREATE INDEX IF NOT EXISTS idx_channels_reward ON channels(reward_id);

CREATE TABLE IF NOT EXISTS spotify_tokens (
  channel_id TEXT PRIMARY KEY,
  access_token_enc TEXT NOT NULL,
  refresh_token_enc TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  scope TEXT,
  spotify_user_id TEXT,
  spotify_display_name TEXT,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (channel_id) REFERENCES channels(twitch_user_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS song_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  channel_id TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'channel_points', -- 'channel_points' | 'fossabot' | 'dashboard'
  redemption_id TEXT,
  track_id TEXT NOT NULL,
  track_uri TEXT NOT NULL,
  track_name TEXT NOT NULL,
  artist_name TEXT NOT NULL,
  album_name TEXT,
  album_art_url TEXT,
  duration_ms INTEGER NOT NULL,
  requester_login TEXT NOT NULL,
  requester_display TEXT NOT NULL,
  requester_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending', -- 'pending' | 'playing' | 'played' | 'skipped' | 'removed'
  requested_at INTEGER NOT NULL,
  played_at INTEGER,
  removed_by TEXT,
  FOREIGN KEY (channel_id) REFERENCES channels(twitch_user_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sr_channel_status ON song_requests(channel_id, status);
CREATE INDEX IF NOT EXISTS idx_sr_redemption ON song_requests(redemption_id);

CREATE TABLE IF NOT EXISTS user_cooldowns (
  channel_id TEXT NOT NULL,
  user_login TEXT NOT NULL,
  last_request_at INTEGER NOT NULL,
  PRIMARY KEY (channel_id, user_login),
  FOREIGN KEY (channel_id) REFERENCES channels(twitch_user_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS skip_votes (
  channel_id TEXT NOT NULL,
  track_id TEXT NOT NULL,
  voter_login TEXT NOT NULL,
  voted_at INTEGER NOT NULL,
  PRIMARY KEY (channel_id, track_id, voter_login),
  FOREIGN KEY (channel_id) REFERENCES channels(twitch_user_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS channel_settings (
  channel_id TEXT PRIMARY KEY,
  requests_enabled INTEGER NOT NULL DEFAULT 1,
  channel_points_enabled INTEGER NOT NULL DEFAULT 1,
  auto_refund_on_error INTEGER NOT NULL DEFAULT 1,
  max_requests_per_user INTEGER NOT NULL DEFAULT 1,
  user_cooldown_seconds INTEGER NOT NULL DEFAULT 30,
  prevent_duplicates INTEGER NOT NULL DEFAULT 1,
  max_pending_requests INTEGER NOT NULL DEFAULT 25,
  mod_bypass_limits INTEGER NOT NULL DEFAULT 1,
  skip_vote_threshold INTEGER NOT NULL DEFAULT 3,
  allow_explicit INTEGER NOT NULL DEFAULT 1,
  overlay_show_next INTEGER NOT NULL DEFAULT 1,
  fossabot_enabled INTEGER NOT NULL DEFAULT 1,
  last_event_at INTEGER,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (channel_id) REFERENCES channels(twitch_user_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS user_rules (
  channel_id TEXT NOT NULL,
  user_login TEXT NOT NULL,
  rule TEXT NOT NULL CHECK (rule IN ('allow', 'deny')),
  note TEXT,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (channel_id, user_login),
  FOREIGN KEY (channel_id) REFERENCES channels(twitch_user_id) ON DELETE CASCADE
);

