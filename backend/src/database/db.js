import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../config.js';

let dbInstance = null;

export const DEFAULT_SETTINGS = {
  requests_enabled: true,
  max_requests_per_user: 1,
  user_cooldown_seconds: 30,
  prevent_duplicates: true,
  max_pending_requests: 25,
  mod_bypass_limits: true,
  skip_vote_threshold: 3,
  allow_explicit: true,
  overlay_show_next: true,
  fossabot_enabled: true,
  last_fossabot_event_at: null,
};

export function initDatabase(customPath = config.dbPath) {
  if (dbInstance) return dbInstance;

  const dir = path.dirname(customPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(customPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS spotify_tokens (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      access_token_enc TEXT NOT NULL,
      refresh_token_enc TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      scope TEXT,
      spotify_user_id TEXT,
      spotify_display_name TEXT,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS song_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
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
      status TEXT NOT NULL DEFAULT 'pending',
      requested_at INTEGER NOT NULL,
      played_at INTEGER,
      removed_by TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_song_requests_status ON song_requests(status);
    CREATE INDEX IF NOT EXISTS idx_song_requests_track_id ON song_requests(track_id);
    CREATE INDEX IF NOT EXISTS idx_song_requests_requester ON song_requests(requester_login);

    CREATE TABLE IF NOT EXISTS user_cooldowns (
      user_login TEXT PRIMARY KEY,
      last_request_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS skip_votes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      track_id TEXT NOT NULL,
      voter_login TEXT NOT NULL,
      voted_at INTEGER NOT NULL,
      UNIQUE(track_id, voter_login)
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_rules (
      user_login TEXT PRIMARY KEY,
      rule TEXT NOT NULL CHECK (rule IN ('allow', 'deny')),
      note TEXT,
      updated_at INTEGER NOT NULL
    );
  `);

  const insertSetting = db.prepare(
    'INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, ?)'
  );
  const now = Date.now();
  for (const [key, val] of Object.entries(DEFAULT_SETTINGS)) {
    insertSetting.run(key, JSON.stringify(val), now);
  }

  dbInstance = db;
  return db;
}

export function getDb() {
  if (!dbInstance) {
    return initDatabase();
  }
  return dbInstance;
}

export function getAllSettings() {
  const db = getDb();
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const result = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    try {
      result[row.key] = JSON.parse(row.value);
    } catch {
      result[row.key] = row.value;
    }
  }
  return result;
}

export function updateSettings(updates) {
  const db = getDb();
  const stmt = db.prepare(
    'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
  );
  const now = Date.now();
  for (const [key, value] of Object.entries(updates)) {
    if (Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, key)) {
      stmt.run(key, JSON.stringify(value), now);
    }
  }
  return getAllSettings();
}

