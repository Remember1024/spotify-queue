import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { config, validateStartupConfig } from './config.js';
import { initDatabase } from './database/db.js';
import authRoutes from './routes/authRoutes.js';
import spotifyRoutes from './routes/spotifyRoutes.js';
import songRequestRoutes from './routes/songRequestRoutes.js';
import fossabotRoutes from './routes/fossabotRoutes.js';
import systemRoutes from './routes/systemRoutes.js';
import { broadcastEvent, getSseClientCount } from './services/events.js';
import { getCurrentPlayback, SpotifyApiError } from './services/spotifyService.js';
import { getPendingQueue, syncPlaybackWithQueue } from './services/queueService.js';
import { getAllSettings } from './database/db.js';

export function createApp() {
  initDatabase();

  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  const allowedOrigins = new Set([
    config.frontendUrl,
    'http://localhost:5173',
    'http://127.0.0.1:5173',
  ]);

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.has(origin)) {
          return callback(null, true);
        }
        return callback(new Error('Not allowed by CORS'));
      },
      credentials: true,
    })
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '100kb' }));

  const generalLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 180,
    standardHeaders: true,
    legacyHeaders: false,
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many login attempts. Please try again later.' },
  });

  const fossabotLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).type('text/plain').send('Rate limit exceeded. Slow down chat requests!');
    },
  });

  app.use('/api', generalLimiter);
  app.use('/api/auth', authLimiter, authRoutes);
  app.use('/api/spotify', spotifyRoutes);
  app.use('/api/song-request', songRequestRoutes);
  app.use('/api/fossabot', fossabotLimiter, fossabotRoutes);
  app.use('/api', systemRoutes);

  app.use((err, req, res, next) => {
    if (err?.message === 'Not allowed by CORS') {
      return res.status(403).json({ error: 'CORS origin not allowed.' });
    }
    console.error('[Server] Unhandled error:', err);
    return res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());

if (isMain) {
  const warnings = validateStartupConfig();
  for (const w of warnings) {
    console.warn(`[Config Warning] ${w}`);
  }

  const app = createApp();
  const server = app.listen(config.port, '127.0.0.1', () => {
    console.log(`[Backend] Twitch Spotify Song Request API listening on http://127.0.0.1:${config.port}`);
  });

  // Poll Spotify playback every 5 seconds when SSE clients (dashboard/overlay) are connected
  let lastTrackId = null;
  let lastIsPlaying = null;
  const pollTimer = setInterval(async () => {
    if (getSseClientCount() === 0) return;
    try {
      const playback = await getCurrentPlayback();
      syncPlaybackWithQueue(playback);
      const pending = getPendingQueue();
      const settings = getAllSettings();
      broadcastEvent('playback_updated', {
        connected: true,
        ...playback,
        nextRequest: settings.overlay_show_next && pending.length > 0 ? pending[0] : null,
        pendingCount: pending.length,
      });
      lastTrackId = playback.track?.id || null;
      lastIsPlaying = playback.isPlaying;
    } catch (err) {
      if (err instanceof SpotifyApiError && err.code === 'NOT_CONNECTED') {
        if (lastTrackId !== null || lastIsPlaying !== false) {
          lastTrackId = null;
          lastIsPlaying = false;
          broadcastEvent('playback_updated', {
            connected: false,
            isPlaying: false,
            track: null,
            device: null,
            progressMs: 0,
            nextRequest: null,
            pendingCount: getPendingQueue().length,
          });
        }
      }
    }
  }, 5000);

  const shutdown = () => {
    clearInterval(pollTimer);
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

