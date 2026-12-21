import React, { useEffect, useState } from 'react';
import {
  Disc3,
  ExternalLink,
  Gift,
  Laptop,
  ListMusic,
  Plus,
  SkipForward,
  Unplug,
  Volume2,
} from 'lucide-react';
import { apiRequest, formatDuration } from '../utils/api.js';
import YouTubePlayer from './YouTubePlayer.jsx';

export default function OverviewTab({
  channel,
  spotifyStatus,
  playback,
  queue,
  onRefresh,
  onNotify,
}) {
  const [manualUrl, setManualUrl] = useState('');
  const [adding, setAdding] = useState(false);
  const [skipping, setSkipping] = useState(false);
  const [rewards, setRewards] = useState([]);
  const [rewardCost, setRewardCost] = useState(500);
  const [creatingReward, setCreatingReward] = useState(false);

  useEffect(() => {
    apiRequest('/api/twitch/rewards')
      .then((res) => setRewards(res.rewards || []))
      .catch(() => {});
  }, [channel?.rewardId]);

  const handleConnectSpotify = async () => {
    try {
      const data = await apiRequest('/api/spotify/auth?mode=json');
      if (data?.url) window.location.href = data.url;
    } catch (err) {
      onNotify(err.message, 'error');
    }
  };

  const handleDisconnectSpotify = async () => {
    try {
      await apiRequest('/api/spotify/disconnect', { method: 'POST' });
      onNotify('Spotify disconnected.', 'info');
      onRefresh();
    } catch (err) {
      onNotify(err.message, 'error');
    }
  };

  const handleCreateReward = async () => {
    setCreatingReward(true);
    try {
      const res = await apiRequest('/api/twitch/rewards', {
        method: 'POST',
        body: JSON.stringify({ title: 'Song Request (Spotify)', cost: Number(rewardCost) || 500 }),
      });
      onNotify(`Created reward "${res.reward.title}" & linked EventSub!`, 'success');
      onRefresh();
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setCreatingReward(false);
    }
  };

  const handleSelectReward = async (e) => {
    const rewardId = e.target.value;
    if (!rewardId) return;
    const found = rewards.find((r) => r.id === rewardId);
    try {
      await apiRequest('/api/twitch/rewards/select', {
        method: 'POST',
        body: JSON.stringify({ rewardId, rewardTitle: found?.title || 'Custom Reward' }),
      });
      onNotify(`Linked reward "${found?.title || rewardId}"!`, 'success');
      onRefresh();
    } catch (err) {
      onNotify(err.message, 'error');
    }
  };

  const handleManualAdd = async (e) => {
    e.preventDefault();
    if (!manualUrl.trim()) return;
    setAdding(true);
    try {
      const data = await apiRequest('/api/song-request/add', {
        method: 'POST',
        body: JSON.stringify({ url: manualUrl.trim() }),
      });
      setManualUrl('');
      onNotify(`Queued "${data.track.name}" by ${data.track.artists}`, 'success');
      onRefresh();
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setAdding(false);
    }
  };

  const handleSkip = async () => {
    setSkipping(true);
    try {
      await apiRequest('/api/song-request/skip', { method: 'POST' });
      onNotify('Skipped to next track.', 'success');
      onRefresh();
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setSkipping(false);
    }
  };

  const track = playback?.track;
  const progressPct =
    track && track.durationMs > 0
      ? Math.min(100, Math.round(((playback.progressMs || 0) / track.durationMs) * 100))
      : 0;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium uppercase tracking-wider text-zinc-400">
              Spotify Account
            </span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                spotifyStatus?.connected
                  ? 'bg-spotify-green/15 text-spotify-green'
                  : 'bg-rose-500/15 text-rose-400'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  spotifyStatus?.connected ? 'bg-spotify-green' : 'bg-rose-400'
                }`}
              />
              {spotifyStatus?.connected ? 'Connected' : 'Disconnected'}
            </span>
          </div>
          <p className="text-lg font-semibold text-white truncate">
            {spotifyStatus?.connected
              ? spotifyStatus.user?.displayName || 'Spotify User'
              : 'Not Linked'}
          </p>
          <div className="mt-4">
            {spotifyStatus?.connected ? (
              <button
                onClick={handleDisconnectSpotify}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-200 transition"
              >
                <Unplug className="h-3.5 w-3.5" />
                Disconnect
              </button>
            ) : (
              <button
                onClick={handleConnectSpotify}
                className="inline-flex items-center gap-1.5 rounded-lg bg-spotify-green hover:bg-spotify-greenHover px-3.5 py-1.5 text-xs font-semibold text-black transition"
              >
                Connect Spotify
              </button>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium uppercase tracking-wider text-zinc-400">
              Active Device
            </span>
            <Laptop className="h-4 w-4 text-zinc-500" />
          </div>
          <p className="text-lg font-semibold text-white truncate">
            {playback?.device?.name || spotifyStatus?.activeDevice?.name || 'No Active Device'}
          </p>
          <p className="text-xs text-zinc-400 mt-1 flex items-center gap-2">
            {playback?.device ? (
              <>
                <span>{playback.device.type}</span>
                <span>•</span>
                <span className="inline-flex items-center gap-1">
                  <Volume2 className="h-3.5 w-3.5" />
                  {playback.device.volumePercent ?? '--'}%
                </span>
              </>
            ) : (
              'Open Spotify Desktop and play/pause a song.'
            )}
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium uppercase tracking-wider text-zinc-400">
              Pending Requests
            </span>
            <ListMusic className="h-4 w-4 text-twitch-purple" />
          </div>
          <p className="text-3xl font-bold text-white">{queue.length}</p>
          <p className="text-xs text-zinc-400 mt-1 truncate">
            {queue[0]
              ? `Next: "${queue[0].track_name}" (@${queue[0].requester_display})`
              : 'Queue is currently empty'}
          </p>
        </div>
      </div>

      {/* Twitch Channel Points Reward Card */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Gift className="h-5 w-5 text-twitch-purple" />
            <div>
              <h2 className="text-sm font-semibold text-white">
                Twitch Channel Points Reward
              </h2>
              <p className="text-xs text-zinc-400">
                Viewers redeem this reward and paste a Spotify track link to auto-queue.
              </p>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium self-start ${
              channel?.eventsubActive && channel?.rewardId
                ? 'bg-spotify-green/15 text-spotify-green'
                : 'bg-amber-500/15 text-amber-300'
            }`}
          >
            {channel?.eventsubActive && channel?.rewardId
              ? `Active: ${channel.rewardTitle}`
              : 'Not Linked Yet'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="flex items-center gap-2">
            <input
              type="number"
              min="1"
              value={rewardCost}
              onChange={(e) => setRewardCost(e.target.value)}
              className="w-28 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-twitch-purple focus:outline-none"
              placeholder="Cost"
            />
            <button
              onClick={handleCreateReward}
              disabled={creatingReward}
              className="flex-1 rounded-xl bg-twitch-purple hover:bg-twitch-purpleHover px-4 py-2 text-xs font-semibold text-white transition disabled:opacity-50"
            >
              {creatingReward ? 'Creating...' : 'Create "Song Request (Spotify)" Reward'}
            </button>
          </div>

          <select
            value={channel?.rewardId || ''}
            onChange={handleSelectReward}
            className="rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-xs text-white focus:border-twitch-purple focus:outline-none"
          >
            <option value="">-- Or select an existing Channel Point reward --</option>
            {rewards.map((r) => (
              <option key={r.id} value={r.id}>
                {r.title} ({r.cost} pts)
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Now Playing Card */}
      <div className="rounded-2xl border border-zinc-800 bg-gradient-to-br from-zinc-900 to-zinc-950 p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">
            Now Playing on Spotify
          </h2>
          {track && (
            <button
              onClick={handleSkip}
              disabled={skipping}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800/80 hover:bg-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-100 transition disabled:opacity-50"
            >
              <SkipForward className="h-3.5 w-3.5" />
              {skipping ? 'Skipping...' : 'Skip Track'}
            </button>
          )}
        </div>

        {track ? (
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5">
            {track.albumArtUrl ? (
              <img
                src={track.albumArtUrl}
                alt={track.album}
                className="h-24 w-24 rounded-xl object-cover shadow-lg border border-zinc-800 shrink-0"
              />
            ) : (
              <div className="h-24 w-24 rounded-xl bg-zinc-800 flex items-center justify-center shrink-0">
                <Disc3 className="h-10 w-10 text-zinc-600" />
              </div>
            )}

            <div className="flex-1 min-w-0 w-full">
              <div className="flex items-center gap-2">
                <h3 className="text-xl font-bold text-white truncate">{track.name}</h3>
                {track.externalUrl && (
                  <a
                    href={track.externalUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-zinc-400 hover:text-spotify-green shrink-0"
                  >
                    <ExternalLink className="h-4 w-4" />
                  </a>
                )}
              </div>
              <p className="text-sm text-zinc-300 truncate mt-0.5">{track.artists}</p>
              <p className="text-xs text-zinc-500 truncate">{track.album}</p>

              <div className="mt-4">
                <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full bg-spotify-green transition-all duration-500"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <div className="flex justify-between text-[11px] text-zinc-500 mt-1">
                  <span>{formatDuration(playback.progressMs)}</span>
                  <span>{formatDuration(track.durationMs)}</span>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="py-8 text-center text-sm text-zinc-500">
            No track is currently playing. Start playback in Spotify Desktop to see live track info.
          </div>
        )}
      </div>

      {/* YouTube Built-in Queue Player */}
      <YouTubePlayer queue={queue} overlayToken={channel?.overlayToken} onRefresh={onRefresh} />

      {/* Quick Add Form */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5">
        <h2 className="text-sm font-semibold text-white mb-3">Quick Add Track to Queue</h2>
        <form onSubmit={handleManualAdd} className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={manualUrl}
            onChange={(e) => setManualUrl(e.target.value)}
            placeholder="Paste Spotify track URL or YouTube video URL..."
            className="flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-spotify-green focus:outline-none"
          />
          <button
            type="submit"
            disabled={adding}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-spotify-green hover:bg-spotify-greenHover px-5 py-2.5 text-sm font-semibold text-black transition disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            {adding ? 'Adding...' : 'Add to Queue'}
          </button>
        </form>
      </div>
    </div>
  );
}
