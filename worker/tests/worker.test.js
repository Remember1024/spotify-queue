import test from 'node:test';
import assert from 'node:assert/strict';

const {
  encryptText,
  decryptText,
  signSessionToken,
  verifySessionToken,
  verifyTwitchEventSubSignature,
} = await import('../src/utils/crypto.js');
const { parseSpotifyTrackUrl } = await import('../src/services/spotifyService.js');
const { parseYouTubeUrl } = await import('../src/services/youtubeService.js');

const SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

test('Web Crypto AES-GCM encrypt/decrypt round-trip', async () => {
  const plain = 'spotify_refresh_token_123';
  const enc = await encryptText(plain, SECRET);
  assert.notEqual(enc, plain);
  assert.equal(await decryptText(enc, SECRET), plain);
});

test('Web Crypto HMAC session sign/verify round-trip', async () => {
  const token = await signSessionToken(
    { channelId: '12345', login: 'streamer', exp: Date.now() + 60000 },
    SECRET
  );
  const verified = await verifySessionToken(token, SECRET);
  assert.equal(verified?.channelId, '12345');
  assert.equal(await verifySessionToken(`${token}x`, SECRET), null);
});

test('Twitch EventSub HMAC-SHA256 signature verification', async () => {
  const messageId = 'msg-123';
  const timestamp = new Date().toISOString();
  const rawBody = JSON.stringify({ challenge: 'abc' });

  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(SECRET),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, enc.encode(`${messageId}${timestamp}${rawBody}`));
  const sigHex = Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  const ok = await verifyTwitchEventSubSignature({
    messageId,
    timestamp,
    rawBody,
    signatureHeader: `sha256=${sigHex}`,
    secret: SECRET,
  });
  assert.equal(ok, true);

  const bad = await verifyTwitchEventSubSignature({
    messageId,
    timestamp,
    rawBody,
    signatureHeader: 'sha256=0000',
    secret: SECRET,
  });
  assert.equal(bad, false);
});

test('parseSpotifyTrackUrl extracts track from Channel Point user_input', () => {
  const res = parseSpotifyTrackUrl('please play https://open.spotify.com/track/4iV5W9uYEdYUVa79Axb7Rh?si=xyz thanks!');
  assert.equal(res.valid, true);
  assert.equal(res.trackId, '4iV5W9uYEdYUVa79Axb7Rh');

  const album = parseSpotifyTrackUrl('https://open.spotify.com/album/1DFixLWuPkv3KT3TnV35m3');
  assert.equal(album.valid, false);
});

test('parseYouTubeUrl accepts watch, youtu.be, music, and shorts URLs', () => {
  assert.equal(parseYouTubeUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ').videoId, 'dQw4w9WgXcQ');
  assert.equal(parseYouTubeUrl('https://youtu.be/dQw4w9WgXcQ?t=12').videoId, 'dQw4w9WgXcQ');
  assert.equal(parseYouTubeUrl('https://music.youtube.com/watch?v=dQw4w9WgXcQ').videoId, 'dQw4w9WgXcQ');
  assert.equal(parseYouTubeUrl('https://www.youtube.com/shorts/dQw4w9WgXcQ').videoId, 'dQw4w9WgXcQ');
  assert.equal(parseYouTubeUrl('https://www.youtube.com/playlist?list=PL123').valid, false);
});

