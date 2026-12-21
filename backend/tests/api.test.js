import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

// Set test env before importing app modules
process.env.ADMIN_PASSWORD = 'test-admin-password-123';
process.env.SESSION_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.SQLITE_DB_PATH = path.join(os.tmpdir(), `tsq-test-${Date.now()}.db`);

const { parseSpotifyTrackUrl } = await import('../src/services/spotifyService.js');
const { encryptText, decryptText, signSessionToken, verifySessionToken } = await import('../src/utils/crypto.js');
const { initDatabase, getAllSettings, updateSettings } = await import('../src/database/db.js');
const { createApp } = await import('../src/server.js');

test('parseSpotifyTrackUrl accepts valid track URLs and URIs', () => {
  const res1 = parseSpotifyTrackUrl('https://open.spotify.com/track/4iV5W9uYEdYUVa79Axb7Rh?si=abc123');
  assert.equal(res1.valid, true);
  assert.equal(res1.trackId, '4iV5W9uYEdYUVa79Axb7Rh');
  assert.equal(res1.trackUri, 'spotify:track:4iV5W9uYEdYUVa79Axb7Rh');

  const res2 = parseSpotifyTrackUrl('https://open.spotify.com/intl-en/track/4iV5W9uYEdYUVa79Axb7Rh');
  assert.equal(res2.valid, true);
  assert.equal(res2.trackId, '4iV5W9uYEdYUVa79Axb7Rh');

  const res3 = parseSpotifyTrackUrl('spotify:track:4iV5W9uYEdYUVa79Axb7Rh');
  assert.equal(res3.valid, true);
});

test('parseSpotifyTrackUrl rejects albums, playlists, and invalid URLs', () => {
  assert.equal(parseSpotifyTrackUrl('https://open.spotify.com/album/1DFixLWuPkv3KT3TnV35m3').valid, false);
  assert.equal(parseSpotifyTrackUrl('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M').valid, false);
  assert.equal(parseSpotifyTrackUrl('https://youtube.com/watch?v=dQw4w9WgXcQ').valid, false);
  assert.equal(parseSpotifyTrackUrl('spotify:playlist:37i9dQZF1DXcBWIGoYBM5M').valid, false);
  assert.equal(parseSpotifyTrackUrl('not-a-url').valid, false);
});

test('AES-256-GCM encryption and session signing round-trip', () => {
  const secret = 'refresh_token_sample_value';
  const encrypted = encryptText(secret);
  assert.notEqual(encrypted, secret);
  assert.equal(decryptText(encrypted), secret);

  const token = signSessionToken({ role: 'admin', exp: Date.now() + 60000 });
  const verified = verifySessionToken(token);
  assert.equal(verified?.role, 'admin');
  assert.equal(verifySessionToken(`${token}tampered`), null);
});

test('SQLite settings initialize with defaults and persist updates', () => {
  initDatabase(process.env.SQLITE_DB_PATH);
  const defaults = getAllSettings();
  assert.equal(defaults.max_requests_per_user, 1);
  assert.equal(defaults.user_cooldown_seconds, 30);
  assert.equal(defaults.prevent_duplicates, true);

  const updated = updateSettings({ user_cooldown_seconds: 45 });
  assert.equal(updated.user_cooldown_seconds, 45);
});

test('HTTP endpoints enforce auth and Fossabot token validation', async () => {
  const app = createApp();
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // Health endpoint works
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.database.status, 'connected');

    // Admin endpoints require authentication
    const settingsRes = await fetch(`${baseUrl}/api/settings`);
    assert.equal(settingsRes.status, 401);

    // Login with valid password
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'test-admin-password-123' }),
    });
    assert.equal(loginRes.status, 200);
    const cookie = loginRes.headers.get('set-cookie');
    assert.ok(cookie);

    // Authenticated settings access succeeds
    const authedSettings = await fetch(`${baseUrl}/api/settings`, {
      headers: { Cookie: cookie.split(';')[0] },
    });
    assert.equal(authedSettings.status, 200);

    // Fossabot endpoint rejects missing token
    const fossabotRes = await fetch(`${baseUrl}/api/fossabot/sr?q=https://open.spotify.com/track/4iV5W9uYEdYUVa79Axb7Rh`);
    assert.equal(fossabotRes.status, 401);
  } finally {
    server.close();
    try {
      fs.unlinkSync(process.env.SQLITE_DB_PATH);
    } catch {
      // ignore cleanup error
    }
  }
});

