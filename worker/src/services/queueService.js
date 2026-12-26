import { getChannelById, getChannelSettings, updateChannelSettings } from '../db/queries.js';
import {
  addTrackToChannelQueue,
  getChannelCurrentPlayback,
  getChannelDevices,
  getSpotifyTrack,
  parseSpotifyTrackUrl,
  searchSpotifyTrack,
  skipChannelTrack,
  SpotifyApiError,
} from './spotifyService.js';
import { updateRedemptionStatus } from './twitchService.js';
import { getYouTubeVideoMetadata, parseYouTubeUrl } from './youtubeService.js';

export class RequestRuleError extends Error {
  constructor(message, status = 400, code = 'RULE_VIOLATION') {
    super(message);
    this.name = 'RequestRuleError';
    this.status = status;
    this.code = code;
  }
}

export async function getPendingQueue(db, channelId) {
  const res = await db
    .prepare(
      `SELECT id, provider, source, track_id, track_uri, track_name, artist_name, album_name, album_art_url,
              duration_ms, requester_login, requester_display, status, requested_at
       FROM song_requests
       WHERE channel_id = ? AND status = 'pending'
       ORDER BY id ASC`
    )
    .bind(channelId)
    .all();
  return res.results || [];
}

export async function getRequestHistory(db, channelId, limit = 50) {
  const safeLimit = Math.min(Math.max(1, Number(limit) || 50), 200);
  const res = await db
    .prepare(
      `SELECT id, provider, source, track_id, track_uri, track_name, artist_name, album_name, album_art_url,
              duration_ms, requester_login, requester_display, status, requested_at, played_at, removed_by
       FROM song_requests
       WHERE channel_id = ?
       ORDER BY id DESC
       LIMIT ?`
    )
    .bind(channelId, safeLimit)
    .all();
  return res.results || [];
}

export async function getUserRules(db, channelId) {
  const res = await db
    .prepare('SELECT user_login, rule, note, updated_at FROM user_rules WHERE channel_id = ? ORDER BY updated_at DESC')
    .bind(channelId)
    .all();
  return res.results || [];
}

export async function setUserRule(db, channelId, userLogin, rule, note = '') {
  const cleanLogin = String(userLogin || '').trim().toLowerCase();
  if (!cleanLogin) throw new RequestRuleError('Twitch username is required.', 400, 'INVALID_USER');

  if (rule === 'clear' || !rule) {
    await db
      .prepare('DELETE FROM user_rules WHERE channel_id = ? AND user_login = ?')
      .bind(channelId, cleanLogin)
      .run();
    return getUserRules(db, channelId);
  }

  if (rule !== 'allow' && rule !== 'deny') {
    throw new RequestRuleError('Rule must be allow, deny, or clear.', 400, 'INVALID_RULE');
  }

  await db
    .prepare(
      `INSERT INTO user_rules (channel_id, user_login, rule, note, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(channel_id, user_login) DO UPDATE SET
         rule = excluded.rule, note = excluded.note, updated_at = excluded.updated_at`
    )
    .bind(channelId, cleanLogin, rule, note || '', Date.now())
    .run();

  return getUserRules(db, channelId);
}

export async function syncPlaybackWithQueue(db, channelId, playback) {
  if (!playback?.track?.id) return;
  const now = Date.now();

  // Mark any previously 'playing' track that is no longer the current track as 'played'
  await db
    .prepare(
      "UPDATE song_requests SET status = 'played', played_at = COALESCE(played_at, ?) WHERE channel_id = ? AND status = 'playing' AND track_id != ?"
    )
    .bind(now, channelId, playback.track.id)
    .run();

  const matchingPending = await db
    .prepare(
      "SELECT id FROM song_requests WHERE channel_id = ? AND track_id = ? AND status = 'pending' ORDER BY id ASC LIMIT 1"
    )
    .bind(channelId, playback.track.id)
    .first();

  if (matchingPending) {
    await db
      .prepare(
        "UPDATE song_requests SET status = 'played', played_at = COALESCE(played_at, ?) WHERE channel_id = ? AND status = 'playing'"
      )
      .bind(now, channelId)
      .run();
    await db
      .prepare("UPDATE song_requests SET status = 'playing', played_at = ? WHERE id = ?")
      .bind(now, matchingPending.id)
      .run();
    await db
      .prepare('DELETE FROM skip_votes WHERE channel_id = ? AND track_id != ?')
      .bind(channelId, playback.track.id)
      .run();
  }
}

export async function addSongRequest(
  env,
  channelId,
  {
    urlOrUri,
    requesterLogin,
    requesterDisplay,
    requesterId = null,
    source = 'channel_points',
    redemptionId = null,
    isModerator = false,
    bypassRules = false,
  }
) {
  const db = env.DB;
  const settings = await getChannelSettings(db, channelId);
  const cleanLogin = String(requesterLogin || 'streamer').trim().toLowerCase();
  const cleanDisplay = String(requesterDisplay || cleanLogin).trim();

  if (!settings.requests_enabled && !bypassRules) {
    throw new RequestRuleError('Song requests are currently paused.', 403, 'REQUESTS_DISABLED');
  }

  const userRule = await db
    .prepare('SELECT rule FROM user_rules WHERE channel_id = ? AND user_login = ?')
    .bind(channelId, cleanLogin)
    .first();

  if (userRule?.rule === 'deny' && !bypassRules) {
    throw new RequestRuleError(`@${cleanDisplay} is blocked from requesting songs.`, 403, 'USER_DENIED');
  }

  const canBypassLimits =
    bypassRules || userRule?.rule === 'allow' || (isModerator && settings.mod_bypass_limits);

  const parsedSpotify = parseSpotifyTrackUrl(urlOrUri);
  const parsedYouTube = parsedSpotify.valid ? { valid: false } : parseYouTubeUrl(urlOrUri);

  let provider = null;
  let trackId = null;
  let prefetchedSpotifyTrack = null;

  if (parsedSpotify.valid) {
    provider = 'spotify';
    trackId = parsedSpotify.trackId;
  } else if (parsedYouTube.valid) {
    provider = 'youtube';
    trackId = parsedYouTube.videoId;
  } else {
    const cleanQuery = String(urlOrUri || '').trim();
    if (!cleanQuery || /^https?:\/\//i.test(cleanQuery) || /^spotify:/i.test(cleanQuery)) {
      throw new RequestRuleError(
        'Please send a valid Spotify track link, YouTube video link, or song name.',
        400,
        'INVALID_URL'
      );
    }
    if (settings.allowed_provider === 'youtube') {
      throw new RequestRuleError(
        'YouTube-only mode requires a YouTube video link.',
        400,
        'PROVIDER_NOT_ALLOWED'
      );
    }
    prefetchedSpotifyTrack = await searchSpotifyTrack(env, channelId, cleanQuery);
    if (!prefetchedSpotifyTrack) {
      throw new RequestRuleError(
        `No Spotify track found for "${cleanQuery}".`,
        404,
        'TRACK_NOT_FOUND'
      );
    }
    provider = 'spotify';
    trackId = prefetchedSpotifyTrack.id;
  }

  if (settings.allowed_provider === 'spotify' && provider !== 'spotify') {
    throw new RequestRuleError('Only Spotify track links are accepted on this channel.', 400, 'PROVIDER_NOT_ALLOWED');
  }
  if (settings.allowed_provider === 'youtube' && provider !== 'youtube') {
    throw new RequestRuleError('Only YouTube video links are accepted on this channel.', 400, 'PROVIDER_NOT_ALLOWED');
  }

  const pendingCountRow = await db
    .prepare("SELECT COUNT(*) AS count FROM song_requests WHERE channel_id = ? AND status = 'pending'")
    .bind(channelId)
    .first();

  if (!canBypassLimits && (pendingCountRow?.count || 0) >= settings.max_pending_requests) {
    throw new RequestRuleError(`Queue is full (${settings.max_pending_requests} pending).`, 429, 'QUEUE_FULL');
  }

  if (!canBypassLimits) {
    const userPending = await db
      .prepare(
        "SELECT COUNT(*) AS count FROM song_requests WHERE channel_id = ? AND status = 'pending' AND requester_login = ?"
      )
      .bind(channelId, cleanLogin)
      .first();
    if ((userPending?.count || 0) >= settings.max_requests_per_user) {
      throw new RequestRuleError(
        `@${cleanDisplay} already has ${userPending.count} pending request(s).`,
        429,
        'USER_LIMIT_REACHED'
      );
    }
  }

  if (!canBypassLimits && settings.user_cooldown_seconds > 0) {
    const cd = await db
      .prepare('SELECT last_request_at FROM user_cooldowns WHERE channel_id = ? AND user_login = ?')
      .bind(channelId, cleanLogin)
      .first();
    if (cd) {
      const elapsed = Math.floor((Date.now() - cd.last_request_at) / 1000);
      const remaining = settings.user_cooldown_seconds - elapsed;
      if (remaining > 0) {
        throw new RequestRuleError(`@${cleanDisplay}, please wait ${remaining}s before requesting again.`, 429, 'COOLDOWN_ACTIVE');
      }
    }
  }

  if (settings.prevent_duplicates) {
    const dup = await db
      .prepare(
        "SELECT id FROM song_requests WHERE channel_id = ? AND track_id = ? AND status IN ('pending', 'playing') LIMIT 1"
      )
      .bind(channelId, trackId)
      .first();
    if (dup) {
      throw new RequestRuleError('That track is already in the queue!', 409, 'DUPLICATE_TRACK');
    }
  }

  let track;
  let activeDevice = null;

  if (provider === 'spotify') {
    track = prefetchedSpotifyTrack || (await getSpotifyTrack(env, channelId, trackId));
    if (!settings.allow_explicit && track.explicit && !canBypassLimits) {
      throw new RequestRuleError('Explicit tracks are disabled.', 400, 'EXPLICIT_DISABLED');
    }

    const devices = await getChannelDevices(env, channelId);
    activeDevice = devices.find((d) => d.is_active) || devices[0];
    if (!activeDevice) {
      throw new SpotifyApiError(
        'No active Spotify device found. Open Spotify Desktop and play/pause a track first.',
        404,
        'NO_ACTIVE_DEVICE'
      );
    }

    await addTrackToChannelQueue(env, channelId, track.uri, activeDevice.id);
  } else {
    track = await getYouTubeVideoMetadata(trackId);
  }

  const now = Date.now();
  const insertResult = await db
    .prepare(
      `INSERT INTO song_requests (
        channel_id, provider, source, redemption_id, track_id, track_uri, track_name, artist_name,
        album_name, album_art_url, duration_ms, requester_login, requester_display, requester_id,
        status, requested_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
    )
    .bind(
      channelId,
      provider,
      source,
      redemptionId,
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
    )
    .run();

  await db
    .prepare(
      `INSERT INTO user_cooldowns (channel_id, user_login, last_request_at)
       VALUES (?, ?, ?)
       ON CONFLICT(channel_id, user_login) DO UPDATE SET last_request_at = excluded.last_request_at`
    )
    .bind(channelId, cleanLogin, now)
    .run();

  await updateChannelSettings(db, channelId, { last_event_at: now });

  const created = await db
    .prepare('SELECT * FROM song_requests WHERE id = ?')
    .bind(insertResult.meta.last_row_id)
    .first();

  return { request: created, track, device: activeDevice };
}

export async function handleChannelPointRedemption(env, event) {
  const channelId = event?.broadcaster_user_id;
  const rewardId = event?.reward?.id;
  const redemptionId = event?.id;
  if (!channelId || !redemptionId) return { ignored: true };

  const channel = await getChannelById(env.DB, channelId);
  if (!channel) return { ignored: true, reason: 'Channel not registered' };

  // Only handle the configured reward if reward_id is set
  if (channel.reward_id && rewardId !== channel.reward_id) {
    return { ignored: true, reason: 'Different reward' };
  }

  const settings = await getChannelSettings(env.DB, channelId);
  if (!settings.channel_points_enabled) {
    if (settings.auto_refund_on_error) {
      await updateRedemptionStatus(env, channelId, rewardId, redemptionId, 'CANCELED');
    }
    return { ignored: true, reason: 'Channel points disabled' };
  }

  // Deduplicate EventSub retries
  const existing = await env.DB.prepare('SELECT id FROM song_requests WHERE redemption_id = ?')
    .bind(redemptionId)
    .first();
  if (existing) {
    return { duplicate: true };
  }

  try {
    const result = await addSongRequest(env, channelId, {
      urlOrUri: event.user_input || '',
      requesterLogin: event.user_login,
      requesterDisplay: event.user_name || event.user_login,
      requesterId: event.user_id,
      source: 'channel_points',
      redemptionId,
      isModerator: event.broadcaster_user_id === event.user_id,
    });

    await updateRedemptionStatus(env, channelId, rewardId, redemptionId, 'FULFILLED');
    return { ok: true, track: result.track };
  } catch (err) {
    console.warn(`[EventSub] Song request failed for ${channel.twitch_login}:`, err.message);
    if (settings.auto_refund_on_error) {
      await updateRedemptionStatus(env, channelId, rewardId, redemptionId, 'CANCELED');
    }
    return { ok: false, error: err.message };
  }
}

export async function removeSongRequest(db, channelId, id, removedBy = 'dashboard') {
  const existing = await db
    .prepare('SELECT * FROM song_requests WHERE id = ? AND channel_id = ?')
    .bind(id, channelId)
    .first();
  if (!existing) throw new RequestRuleError('Song request not found.', 404, 'NOT_FOUND');
  if (existing.status !== 'pending') {
    throw new RequestRuleError('Only pending requests can be removed.', 400, 'NOT_PENDING');
  }
  await db
    .prepare("UPDATE song_requests SET status = 'removed', removed_by = ? WHERE id = ?")
    .bind(removedBy, id)
    .run();
  return existing;
}

export async function clearPendingRequests(db, channelId, removedBy = 'dashboard') {
  const res = await db
    .prepare("UPDATE song_requests SET status = 'removed', removed_by = ? WHERE channel_id = ? AND status = 'pending'")
    .bind(removedBy, channelId)
    .run();
  return res.meta?.changes || 0;
}

export async function castSkipVote(env, channelId, { voterLogin, voterDisplay, forceSkip = false }) {
  const settings = await getChannelSettings(env.DB, channelId);
  const threshold = Math.max(1, settings.skip_vote_threshold || 3);
  const playback = await getChannelCurrentPlayback(env, channelId);

  if (!playback.track) {
    throw new RequestRuleError('Nothing is currently playing on Spotify.', 404, 'NOTHING_PLAYING');
  }

  const trackId = playback.track.id;
  if (forceSkip) {
    await skipChannelTrack(env, channelId, playback.device?.id || null);
    await env.DB.prepare('DELETE FROM skip_votes WHERE channel_id = ? AND track_id = ?')
      .bind(channelId, trackId)
      .run();
    await env.DB.prepare(
      "UPDATE song_requests SET status = 'skipped' WHERE channel_id = ? AND track_id = ? AND status = 'playing'"
    )
      .bind(channelId, trackId)
      .run();
    return { skipped: true, votes: 0, threshold, track: playback.track };
  }

  const cleanVoter = String(voterLogin || '').trim().toLowerCase();
  const existingVote = await env.DB.prepare(
    'SELECT 1 FROM skip_votes WHERE channel_id = ? AND track_id = ? AND voter_login = ?'
  )
    .bind(channelId, trackId, cleanVoter)
    .first();

  let alreadyVoted = Boolean(existingVote);
  if (!alreadyVoted) {
    await env.DB.prepare(
      'INSERT INTO skip_votes (channel_id, track_id, voter_login, voted_at) VALUES (?, ?, ?, ?)'
    )
      .bind(channelId, trackId, cleanVoter, Date.now())
      .run();
  }

  const countRow = await env.DB.prepare(
    'SELECT COUNT(*) AS count FROM skip_votes WHERE channel_id = ? AND track_id = ?'
  )
    .bind(channelId, trackId)
    .first();

  const votes = countRow?.count || 0;
  if (votes >= threshold) {
    await skipChannelTrack(env, channelId, playback.device?.id || null);
    await env.DB.prepare('DELETE FROM skip_votes WHERE channel_id = ? AND track_id = ?')
      .bind(channelId, trackId)
      .run();
    await env.DB.prepare(
      "UPDATE song_requests SET status = 'skipped' WHERE channel_id = ? AND track_id = ? AND status = 'playing'"
    )
      .bind(channelId, trackId)
      .run();
    return { skipped: true, votes, threshold, track: playback.track, voterDisplay };
  }

  return { skipped: false, alreadyVoted, votes, threshold, track: playback.track, voterDisplay };
}

export async function updateYouTubePlaybackState(
  db,
  channelId,
  { requestId, isPlaying = false, progressMs = 0, durationMs = 0, ended = false }
) {
  const now = Date.now();
  const reqId = Number.parseInt(requestId, 10);
  if (!Number.isFinite(reqId)) {
    throw new RequestRuleError('Invalid YouTube request ID.', 400, 'INVALID_ID');
  }

  if (ended) {
    await db
      .prepare(
        "UPDATE song_requests SET status = 'played', played_at = COALESCE(played_at, ?) WHERE id = ? AND channel_id = ? AND provider = 'youtube'"
      )
      .bind(now, reqId, channelId)
      .run();
    await db
      .prepare(
        'UPDATE channels SET yt_current_request_id = NULL, yt_is_playing = 0, yt_progress_ms = 0, yt_updated_at = ? WHERE twitch_user_id = ?'
      )
      .bind(now, channelId)
      .run();
    return { ended: true };
  }

  await db
    .prepare(
      "UPDATE song_requests SET status = 'played', played_at = COALESCE(played_at, ?) WHERE channel_id = ? AND provider = 'youtube' AND status = 'playing' AND id != ?"
    )
    .bind(now, channelId, reqId)
    .run();

  if (durationMs > 0) {
    await db
      .prepare(
        "UPDATE song_requests SET status = 'playing', played_at = COALESCE(played_at, ?), duration_ms = ? WHERE id = ? AND channel_id = ? AND provider = 'youtube'"
      )
      .bind(now, Math.round(durationMs), reqId, channelId)
      .run();
  } else {
    await db
      .prepare(
        "UPDATE song_requests SET status = 'playing', played_at = COALESCE(played_at, ?) WHERE id = ? AND channel_id = ? AND provider = 'youtube'"
      )
      .bind(now, reqId, channelId)
      .run();
  }

  await db
    .prepare(
      'UPDATE channels SET yt_current_request_id = ?, yt_is_playing = ?, yt_progress_ms = ?, yt_updated_at = ? WHERE twitch_user_id = ?'
    )
    .bind(reqId, isPlaying ? 1 : 0, Math.max(0, Math.round(progressMs)), now, channelId)
    .run();

  return { ok: true };
}

export async function getUnifiedCurrentPlayback(env, channelId) {
  const channel = await getChannelById(env.DB, channelId);
  const pending = await getPendingQueue(env.DB, channelId);
  const settings = await getChannelSettings(env.DB, channelId);
  const nextCount = settings.overlay_show_next
    ? Math.min(Math.max(0, Number(settings.overlay_next_count ?? 1)), 4)
    : 0;
  const nextQueue = nextCount > 0 ? pending.slice(0, nextCount) : [];
  const nextRequest = nextQueue[0] || null;

  let spotifyPlayback = null;
  let spotifyConnected = false;
  try {
    spotifyPlayback = await getChannelCurrentPlayback(env, channelId);
    spotifyConnected = true;
    await syncPlaybackWithQueue(env.DB, channelId, spotifyPlayback);
  } catch (err) {
    spotifyConnected = !(err instanceof SpotifyApiError && err.code === 'NOT_CONNECTED');
  }

  // Prefer active Spotify playback if playing
  if (spotifyPlayback?.track && spotifyPlayback.isPlaying) {
    return {
      connected: spotifyConnected,
      provider: 'spotify',
      overlayPreset: settings.overlay_preset || 'modern',
      ...spotifyPlayback,
      nextRequest,
      nextQueue,
      pendingCount: pending.length,
    };
  }

  // Check active YouTube playback reported by the streamer's Dashboard player
  if (channel?.yt_current_request_id && channel.yt_updated_at && Date.now() - channel.yt_updated_at < 30000) {
    const ytRow = await env.DB.prepare(
      'SELECT * FROM song_requests WHERE id = ? AND channel_id = ?'
    )
      .bind(channel.yt_current_request_id, channelId)
      .first();

    if (ytRow && ytRow.status === 'playing') {
      return {
        connected: true,
        provider: 'youtube',
        overlayPreset: settings.overlay_preset || 'modern',
        isPlaying: Boolean(channel.yt_is_playing),
        device: { name: 'Dashboard YouTube Player', type: 'Browser', isActive: true },
        track: {
          id: ytRow.track_id,
          uri: ytRow.track_uri,
          name: ytRow.track_name,
          artists: ytRow.artist_name,
          album: 'YouTube',
          albumArtUrl: ytRow.album_art_url,
          durationMs: ytRow.duration_ms || 0,
          externalUrl: ytRow.track_uri,
        },
        progressMs: channel.yt_progress_ms || 0,
        nextRequest,
        nextQueue,
        pendingCount: pending.length,
      };
    }
  }

  return {
    connected: spotifyConnected,
    provider: spotifyPlayback?.track ? 'spotify' : null,
    overlayPreset: settings.overlay_preset || 'modern',
    ...(spotifyPlayback || { isPlaying: false, device: null, track: null, progressMs: 0 }),
    nextRequest,
    nextQueue,
    pendingCount: pending.length,
  };
}

