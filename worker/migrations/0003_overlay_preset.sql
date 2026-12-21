-- Add configurable OBS overlay preset per channel

ALTER TABLE channel_settings ADD COLUMN overlay_preset TEXT NOT NULL DEFAULT 'modern';

