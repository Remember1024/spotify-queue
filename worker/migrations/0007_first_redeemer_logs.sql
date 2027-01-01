-- Store chronological First Redeemer logs per channel for counts & leaderboard

CREATE TABLE IF NOT EXISTS first_redeemer_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  channel_id TEXT NOT NULL,
  user_id TEXT,
  user_login TEXT NOT NULL,
  display_name TEXT NOT NULL,
  reward_id TEXT,
  reward_title TEXT,
  session_id TEXT,
  redeemed_at INTEGER NOT NULL,
  FOREIGN KEY (channel_id) REFERENCES channels(twitch_user_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_fr_logs_channel_user ON first_redeemer_logs(channel_id, user_login);
CREATE INDEX IF NOT EXISTS idx_fr_logs_channel_time ON first_redeemer_logs(channel_id, redeemed_at DESC);

