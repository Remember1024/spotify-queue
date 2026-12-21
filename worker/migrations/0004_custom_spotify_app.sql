-- Allow each streamer to optionally use their own Spotify Developer App credentials

ALTER TABLE channels ADD COLUMN custom_spotify_client_id TEXT;
ALTER TABLE channels ADD COLUMN custom_spotify_client_secret_enc TEXT;

