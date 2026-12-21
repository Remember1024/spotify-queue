import { getAllSettings, getDb } from '../database/db.js';
import { broadcastEvent } from './events.js';
import {
  addTrackToQueue,
  getCurrentPlayback,
  getDevices,
  getTrack,
  parseSpotifyTrackUrl,
  skipToNextTrack,
  SpotifyApiError,
} from './spotifyService.js';

export class RequestRuleError extends Error {
  constructor(message, status = 400, code = 'RULE_VIOLATION') {
    super(message);
    this.name = 'RequestRuleError';
    this.status = status;
    this.code = code;
  }
}

export function getPendingQueue() {
  const db = getDb();
  return db
    .prepare(
      `SELECT id, track_id, track_uri, track_name, artist_name, album_name, album_art_url, duration_ms,
              requester_login, requester_display, status, requested_at
       FROM song_requests
       WHERE status = 'pending'
       ORDER BY id ASC`
    )
    .all();
}

export function getRequestHistory(limit = 50) {
  const db = getDb();
  const safeLimit = Math.min(Math.max(1, Number(limit) || 50), 200);
  return db
    .prepare(
      `SELECT id, track_id, track_uri, track_name, artist_name, album_name, album_art_url, duration_ms,
              requester_login, requester_display, status, requested_at, played_at, removed_by
       FROM song_requests
       ORDER BY id DESC
       LIMIT ?`
    )
    .all(safeLimit);
}

export function getUserRules() {
  const db = getDb();
  return db.prepare('SELECT user_login, rule, note, updated_at FROM user_rules ORDER BY updated_at DESC').all();
}

export function setUserRule(userLogin, rule, note = '') {
  const cleanLogin = (userLogin || '').trim().toLowerCase();
  if (!cleanLogin) {
    throw new RequestRuleError('Twitch username is required.', 400, 'INVALID_USER');
  }
  const db = getDb();
  if (rule === 'clear' || !rule) {
    db.prepare('DELETE FROM user_rules WHERE user_login = ?').run(cleanLogin);
    return getUserRules();
  }
  if (rule !== 'allow' && rule !== 'deny') {
    throw new RequestRuleError('Rule must be allow, deny, or clear.', 400, 'INVALID_RULE');
  }
  db.prepare(
    `INSERT INTO user_rules (user_login, rule, note, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(user_login) DO UPDATE SET rule = excluded.rule, note = excluded.note, updated_at = excluded.updated_at`
  ).run(cleanLogin, rule, note || '', Date.now());
  return getUserRules();
}

export function syncPlaybackWithQueue(playback) {
  if (!playback?.track?.id) return;
  const db = getDb();

  const matchingPending = db
    .prepare("SELECT id FROM song_requests WHERE track_id = ? AND status = 'pending' ORDER BY id ASC LIMIT 1")
    .get(playback.track.id);

  if (matchingPending) {
    const now = Date.now();
    db.prepare("UPDATE song_requests SET status = 'played', played_at = COALESCE(played_at, ?) WHERE status = 'playing'").run(now);
    db.prepare("UPDATE song_requests SET status = 'playing', played_at = ? WHERE id = ?").run(now, matchingPending.id);
    // Clear skip votes from previous tracks
    db.prepare('DELETE FROM skip_votes WHERE track_id != ?').run(playback.track.id);
    broadcastEvent('queue_updated', { queue: getPendingQueue() });
  }
}

export async function addSongRequest({
  urlOrUri,
  requesterLogin,
  requesterDisplay,
  requesterId = null,
  isModerator = false,
  bypassRules = false,
}) {
  const settings = getAllSettings();
  const cleanLogin = (requesterLogin || 'streamer').trim().toLowerCase();
  const cleanDisplay = (requesterDisplay || cleanLogin).trim();
  const db = getDb();

  if (!settings.requests_enabled && !bypassRules) {
    throw new RequestRuleError('Song requests are currently paused.', 403, 'REQUESTS_DISABLED');
  }

  // Check explicit user allow/deny list
  const userRule = db.prepare('SELECT rule FROM user_rules WHERE user_login = ?').get(cleanLogin);
  if (userRule?.rule === 'deny' && !bypassRules) {
    throw new RequestRuleError(`@${cleanDisplay} is not permitted to request songs.`, 403, 'USER_DENIED');
  }

  const canBypassLimits = bypassRules || userRule?.rule === 'allow' || (isModerator && settings.mod_bypass_limits);

  // Validate Spotify track URL strictly
  const parsed = parseSpotifyTrackUrl(urlOrUri);
  if (!parsed.valid) {
    throw new RequestRuleError(parsed.reason, 400, 'INVALID_SPOTIFY_URL');
  }

  // Check max pending requests globally
  const pendingCountRow = db.prepare("SELECT COUNT(*) AS count FROM song_requests WHERE status = 'pending'").get();
  if (!canBypassLimits && pendingCountRow.count >= Number(settings.max_pending_requests)) {
    throw new RequestRuleError(
      `The request queue is full (${settings.max_pending_requests} pending). Please wait a bit!`,
      429,
      'QUEUE_FULL'
    );
  }

  // Check max requests per user
  if (!canBypassLimits) {
    const userPendingRow = db
      .prepare("SELECT COUNT(*) AS count FROM song_requests WHERE status = 'pending' AND requester_login = ?")
      .get(cleanLogin);
    if (userPendingRow.count >= Number(settings.max_requests_per_user)) {
      throw new RequestRuleError(
        `@${cleanDisplay}, you already have ${userPendingRow.count} pending request(s) (max ${settings.max_requests_per_user}).`,
        429,
        'USER_LIMIT_REACHED'
      );
    }
  }

  // Check user cooldown
  if (!canBypassLimits && Number(settings.user_cooldown_seconds) > 0) {
    const cooldownRow = db.prepare('SELECT last_request_at FROM user_cooldowns WHERE user_login = ?').get(cleanLogin);
    if (cooldownRow) {
      const elapsedSec = Math.floor((Date.now() - cooldownRow.last_request_at) / 1000);
      const remaining = Number(settings.user_cooldown_seconds) - elapsedSec;
      if (remaining > 0) {
        throw new RequestRuleError(
          `@${cleanDisplay}, please wait ${remaining}s before requesting another song.`,
          429,
          'COOLDOWN_ACTIVE'
        );
      }
    }
  }

  // Check duplicate track in active queue
  if (settings.prevent_duplicates) {
    const duplicate = db
      .prepare("SELECT id, requester_display FROM song_requests WHERE track_id = ? AND status IN ('pending', 'playing') LIMIT 1")
      .get(parsed.trackId);
    if (duplicate) {
      throw new RequestRuleError(
        'That track is already in the request queue!',
        409,
        'DUPLICATE_TRACK'
      );
    }
  }

  // Fetch track metadata from Spotify
  const track = await getTrack(parsed.trackId);
  if (!settings.allow_explicit && track.explicit && !canBypassLimits) {
    throw new RequestRuleError('Explicit tracks are currently disabled.', 400, 'EXPLICIT_DISABLED');
  }

  // Verify an active or available Spotify device exists before queuing
  const devices = await getDevices();
  const activeDevice = devices.find((d) => d.is_active) || devices[0];
  if (!activeDevice) {
    throw new SpotifyApiError(
      'No active Spotify device found. Please open Spotify Desktop and play/pause a track first.',
      404,
      'NO_ACTIVE_DEVICE'
    );
  }

  // Add to Spotify playback queue (POST /v1/me/player/queue)
  await addTrackToQueue(track.uri, activeDevice.id);

  // Record in SQLite
  const now = Date.now();
  const info = db
    .prepare(
      `INSERT INTO song_requests
       (track_id, track_uri, track_name, artist_name, album_name, album_art_url, duration_ms,
        requester_login, requester_display, requester_id, status, requested_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
    )
    .run(
      track.id,
      track.uri,
      track.name,
      track.artists,
      track.album,
      track.albumArtUrl,
      track.durationMs,
      cleanLogin,
      cleanDisplay,
      requesterId,
      now
    );

  db.prepare(
    `INSERT INTO user_cooldowns (user_login, last_request_at)
     VALUES (?, ?)
     ON CONFLICT(user_login) DO UPDATE SET last_request_at = excluded.last_request_at`
  ).run(cleanLogin, now);

  const created = db.prepare('SELECT * FROM song_requests WHERE id = ?').get(info.lastInsertRowid);
  broadcastEvent('queue_updated', { queue: getPendingQueue() });

  return {
    request: created,
    track,
    device: activeDevice,
  };
}

export function removeSongRequest(id, removedBy = 'dashboard') {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM song_requests WHERE id = ?').get(id);
  if (!existing) {
    throw new RequestRuleError('Song request not found.', 404, 'NOT_FOUND');
  }
  if (existing.status !== 'pending') {
    throw new RequestRuleError('Only pending requests can be removed.', 400, 'NOT_PENDING');
  }

  db.prepare("UPDATE song_requests SET status = 'removed', removed_by = ? WHERE id = ?").run(removedBy, id);
  broadcastEvent('queue_updated', { queue: getPendingQueue() });
  return existing;
}

export function removeMatchingRequest(query, removedBy = 'moderator') {
  const db = getDb();
  const trimmed = (query || '').trim();
  let target = null;

  if (!trimmed) {
    // Remove the most recently added pending request
    target = db.prepare("SELECT * FROM song_requests WHERE status = 'pending' ORDER BY id DESC LIMIT 1").get();
  } else if (/^\d+$/.test(trimmed)) {
    // Remove by 1-based queue position or ID
    const pending = getPendingQueue();
    const index = Number.parseInt(trimmed, 10) - 1;
    if (index >= 0 && index < pending.length) {
      target = pending[index];
    } else {
      target = db.prepare("SELECT * FROM song_requests WHERE id = ? AND status = 'pending'").get(Number.parseInt(trimmed, 10));
    }
  } else {
    const parsed = parseSpotifyTrackUrl(trimmed);
    if (parsed.valid) {
      target = db.prepare("SELECT * FROM song_requests WHERE track_id = ? AND status = 'pending' LIMIT 1").get(parsed.trackId);
    } else {
      const likePattern = `%${trimmed.toLowerCase()}%`;
      target = db
        .prepare(
          "SELECT * FROM song_requests WHERE status = 'pending' AND (LOWER(track_name) LIKE ? OR LOWER(artist_name) LIKE ? OR LOWER(requester_login) = ?) ORDER BY id DESC LIMIT 1"
        )
        .get(likePattern, likePattern, trimmed.toLowerCase());
    }
  }

  if (!target) {
    throw new RequestRuleError('No matching pending song request found.', 404, 'NOT_FOUND');
  }

  db.prepare("UPDATE song_requests SET status = 'removed', removed_by = ? WHERE id = ?").run(removedBy, target.id);
  broadcastEvent('queue_updated', { queue: getPendingQueue() });
  return target;
}

export function clearPendingRequests(removedBy = 'dashboard') {
  const db = getDb();
  const result = db
    .prepare("UPDATE song_requests SET status = 'removed', removed_by = ? WHERE status = 'pending'")
    .run(removedBy);
  broadcastEvent('queue_updated', { queue: getPendingQueue() });
  return result.changes;
}

export async function castSkipVote({ voterLogin, voterDisplay, isModerator = false, forceSkip = false }) {
  const settings = getAllSettings();
  const threshold = Math.max(1, Number(settings.skip_vote_threshold) || 3);
  const playback = await getCurrentPlayback();

  if (!playback.track) {
    throw new RequestRuleError('Nothing is currently playing on Spotify.', 404, 'NOTHING_PLAYING');
  }

  const db = getDb();
  const trackId = playback.track.id;

  if (forceSkip) {
    await skipToNextTrack(playback.device?.id || null);
    db.prepare('DELETE FROM skip_votes WHERE track_id = ?').run(trackId);
    db.prepare("UPDATE song_requests SET status = 'skipped' WHERE track_id = ? AND status = 'playing'").run(trackId);
    broadcastEvent('skip_vote_updated', { trackId, votes: 0, threshold, skipped: true });
    return { skipped: true, votes: 0, threshold, track: playback.track };
  }

  const cleanVoter = (voterLogin || '').trim().toLowerCase();
  if (!cleanVoter) {
    throw new RequestRuleError('Voter identity could not be verified.', 400, 'INVALID_VOTER');
  }

  try {
    db.prepare('INSERT INTO skip_votes (track_id, voter_login, voted_at) VALUES (?, ?, ?)').run(
      trackId,
      cleanVoter,
      Date.now()
    );
  } catch {
    const countRow = db.prepare('SELECT COUNT(*) AS count FROM skip_votes WHERE track_id = ?').get(trackId);
    return {
      alreadyVoted: true,
      skipped: false,
      votes: countRow.count,
      threshold,
      track: playback.track,
      voterDisplay,
    };
  }

  const countRow = db.prepare('SELECT COUNT(*) AS count FROM skip_votes WHERE track_id = ?').get(trackId);
  const votes = countRow.count;

  if (votes >= threshold) {
    await skipToNextTrack(playback.device?.id || null);
    db.prepare('DELETE FROM skip_votes WHERE track_id = ?').run(trackId);
    db.prepare("UPDATE song_requests SET status = 'skipped' WHERE track_id = ? AND status = 'playing'").run(trackId);
    broadcastEvent('skip_vote_updated', { trackId, votes: 0, threshold, skipped: true });
    return { skipped: true, votes, threshold, track: playback.track, voterDisplay };
  }

  broadcastEvent('skip_vote_updated', { trackId, votes, threshold, skipped: false });
  return { skipped: false, votes, threshold, track: playback.track, voterDisplay };
}

