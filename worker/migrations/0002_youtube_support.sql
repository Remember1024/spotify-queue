-- Add YouTube support alongside Spotify (multi-provider)

ALTER TABLE channels ADD COLUMN yt_current_request_id INTEGER;
ALTER TABLE channels ADD COLUMN yt_is_playing INTEGER NOT NULL DEFAULT 0;
ALTER TABLE channels ADD COLUMN yt_progress_ms INTEGER NOT NULL DEFAULT 0;
ALTER TABLE channels ADD COLUMN yt_updated_at INTEGER;

ALTER TABLE song_requests ADD COLUMN provider TEXT NOT NULL DEFAULT 'spotify';

ALTER TABLE channel_settings ADD COLUMN allowed_provider TEXT NOT NULL DEFAULT 'both';

