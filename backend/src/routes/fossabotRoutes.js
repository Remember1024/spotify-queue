import { Router } from 'express';
import { verifyFossabotRequest } from '../middleware/fossabot.js';
import {
  addSongRequest,
  castSkipVote,
  getPendingQueue,
  removeMatchingRequest,
  RequestRuleError,
} from '../services/queueService.js';
import { getCurrentPlayback, SpotifyApiError } from '../services/spotifyService.js';

const router = Router();

// All Fossabot endpoints require official Fossabot token validation
router.use(verifyFossabotRequest);

function sendChat(res, message) {
  // Twitch chat limit is 500 chars; keep responses clean and under 400 chars
  const safe = String(message || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 400);
  return res.status(200).type('text/plain; charset=utf-8').send(safe);
}

// !sr <Spotify URL>
router.get('/sr', async (req, res) => {
  const rawQuery = String(req.query.q || req.query.url || '').trim();
  if (!rawQuery) {
    return sendChat(res, `@${req.fossabot.userDisplay || 'viewer'}, usage: !sr https://open.spotify.com/track/...`);
  }

  // Extract first token if user typed extra words after the URL
  const firstToken = rawQuery.split(/\s+/)[0];

  try {
    const { track } = await addSongRequest({
      urlOrUri: firstToken,
      requesterLogin: req.fossabot.userLogin,
      requesterDisplay: req.fossabot.userDisplay,
      requesterId: req.fossabot.userId,
      isModerator: req.fossabot.isModerator,
    });

    return sendChat(
      res,
      `Added to queue: "${track.name}" by ${track.artists} (requested by @${req.fossabot.userDisplay})`
    );
  } catch (err) {
    if (err instanceof RequestRuleError || err instanceof SpotifyApiError) {
      return sendChat(res, err.message);
    }
    console.error('[Fossabot !sr] Unexpected error:', err.message);
    return sendChat(res, 'Could not add that track right now. Please try again shortly.');
  }
});

// !song
router.get('/song', async (req, res) => {
  try {
    const playback = await getCurrentPlayback();
    if (!playback.track) {
      return sendChat(res, 'No track is currently playing on Spotify.');
    }
    const statusLabel = playback.isPlaying ? 'Now Playing' : 'Paused';
    return sendChat(
      res,
      `${statusLabel}: "${playback.track.name}" by ${playback.track.artists} — ${playback.track.externalUrl || ''}`.trim()
    );
  } catch (err) {
    if (err instanceof SpotifyApiError) {
      return sendChat(res, err.message);
    }
    return sendChat(res, 'Unable to check the current song right now.');
  }
});

// !queue
router.get('/queue', (req, res) => {
  const pending = getPendingQueue();
  if (pending.length === 0) {
    return sendChat(res, 'The song request queue is empty! Use !sr <Spotify track link> to request a song.');
  }

  const preview = pending
    .slice(0, 3)
    .map((item, idx) => `${idx + 1}. "${item.track_name}" - ${item.artist_name} (@${item.requester_display})`)
    .join(' | ');

  const extra = pending.length > 3 ? ` (+${pending.length - 3} more)` : '';
  return sendChat(res, `Queue (${pending.length}): ${preview}${extra}`);
});

// !skip
router.get('/skip', async (req, res) => {
  try {
    const result = await castSkipVote({
      voterLogin: req.fossabot.userLogin,
      voterDisplay: req.fossabot.userDisplay,
      isModerator: req.fossabot.isModerator,
      forceSkip: false,
    });

    if (result.skipped) {
      return sendChat(
        res,
        `Skip vote passed (${result.votes}/${result.threshold})! Skipping "${result.track.name}".`
      );
    }

    if (result.alreadyVoted) {
      return sendChat(
        res,
        `@${req.fossabot.userDisplay}, you already voted to skip "${result.track.name}" (${result.votes}/${result.threshold}).`
      );
    }

    return sendChat(
      res,
      `Skip vote recorded (${result.votes}/${result.threshold}) for "${result.track.name}".`
    );
  } catch (err) {
    if (err instanceof RequestRuleError || err instanceof SpotifyApiError) {
      return sendChat(res, err.message);
    }
    return sendChat(res, 'Unable to process skip vote right now.');
  }
});

// !remove (moderator only)
router.get('/remove', (req, res) => {
  if (!req.fossabot.isModerator) {
    return sendChat(res, `@${req.fossabot.userDisplay}, only moderators can use !remove.`);
  }

  const query = String(req.query.q || '').trim();
  try {
    const removed = removeMatchingRequest(query, req.fossabot.userLogin || 'moderator');
    return sendChat(
      res,
      `Removed "${removed.track_name}" by ${removed.artist_name} (requested by @${removed.requester_display}).`
    );
  } catch (err) {
    if (err instanceof RequestRuleError) {
      return sendChat(res, err.message);
    }
    return sendChat(res, 'Could not remove that song from the queue.');
  }
});

// !help
router.get('/help', (req, res) => {
  return sendChat(
    res,
    'Music Commands: !sr <Spotify track link> | !song | !queue | !skip | !remove (mods)'
  );
});

export default router;

