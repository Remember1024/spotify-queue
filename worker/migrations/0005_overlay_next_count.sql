-- Allow each channel to choose 1-4 upcoming songs to display on OBS Overlay

ALTER TABLE channel_settings ADD COLUMN overlay_next_count INTEGER NOT NULL DEFAULT 1;

