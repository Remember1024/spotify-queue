import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendRoot = path.resolve(__dirname, '..');

dotenv.config({ path: path.join(backendRoot, '.env') });

export const config = {
  port: Number.parseInt(process.env.PORT || '8787', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  adminPassword: process.env.ADMIN_PASSWORD || 'admin123',
  sessionSecret: process.env.SESSION_SECRET || 'dev-only-insecure-secret-change-me-immediately',
  spotify: {
    clientId: process.env.SPOTIFY_CLIENT_ID || '343b145baebc4c1db3600fe2aa4e5ab1',
    clientSecret: process.env.SPOTIFY_CLIENT_SECRET || '338a3ea8d2684ad2a9c65f2c613e0af0',
    redirectUri: process.env.SPOTIFY_REDIRECT_URI || 'http://127.0.0.1:8787/api/spotify/callback',
    scopes: [
      'user-modify-playback-state',
      'user-read-playback-state',
      'user-read-currently-playing',
    ],
  },
  fossabot: {
    apiBase: (process.env.FOSSABOT_API_BASE || 'https://api.fossabot.com/v2').replace(/\/$/, ''),
    channelLogin: (process.env.TWITCH_CHANNEL_LOGIN || '').trim().toLowerCase(),
    channelId: (process.env.TWITCH_CHANNEL_ID || '').trim(),
  },
  dbPath: path.resolve(backendRoot, process.env.SQLITE_DB_PATH || './data/song_requests.db'),
};

export function validateStartupConfig() {
  const warnings = [];
  if (!config.adminPassword || config.adminPassword === 'change-this-strong-password') {
    warnings.push('ADMIN_PASSWORD is not set or uses the default placeholder.');
  }
  if (
    !process.env.SESSION_SECRET ||
    process.env.SESSION_SECRET.includes('replace-with-a-random') ||
    config.sessionSecret.length < 32
  ) {
    warnings.push('SESSION_SECRET should be a random string of at least 32 characters.');
  }
  if (!config.spotify.clientId || !config.spotify.clientSecret) {
    warnings.push('SPOTIFY_CLIENT_ID or SPOTIFY_CLIENT_SECRET is missing. Spotify OAuth will be unavailable.');
  }
  if (!config.fossabot.channelLogin) {
    warnings.push('TWITCH_CHANNEL_LOGIN is not set. Fossabot requests will not restrict by channel login.');
  }
  return warnings;
}

