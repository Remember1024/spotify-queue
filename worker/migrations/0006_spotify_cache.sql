-- Cache Spotify playback in D1 and store 429 rate-limit backoff timestamp

ALTER TABLE channels ADD COLUMN spotify_playback_cache TEXT;
ALTER TABLE channels ADD COLUMN spotify_playback_cached_at INTEGER;
ALTER TABLE channels ADD COLUMN spotify_rate_limit_until INTEGER;

