import React, { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Disc3 } from 'lucide-react';
import { apiRequest, formatDuration } from '../utils/api.js';
import { extractAlbumPalette } from '../utils/color.js';

export default function Overlay() {
  const { token } = useParams();
  const [searchParams] = useSearchParams();
  const queryPreset = searchParams.get('preset');

  const [playback, setPlayback] = useState(null);
  const [progressMs, setProgressMs] = useState(0);
  const [palette, setPalette] = useState(null);

  useEffect(() => {
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';

    if (!token) return;

    let cancelled = false;
    const fetchOverlay = async () => {
      try {
        const data = await apiRequest(`/api/overlay/${encodeURIComponent(token)}`);
        if (!cancelled) {
          setPlayback(data);
          setProgressMs(data?.progressMs || 0);
        }
      } catch {
        // ignore transient network errors in OBS
      }
    };

    fetchOverlay();
    const poll = setInterval(fetchOverlay, 8000);
    return () => {
      cancelled = true;
      clearInterval(poll);
    };
  }, [token]);

  useEffect(() => {
    if (!playback?.isPlaying || !playback?.track?.durationMs) return;
    const timer = setInterval(() => {
      setProgressMs((prev) => Math.min(playback.track.durationMs, prev + 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, [playback?.isPlaying, playback?.track?.durationMs]);

  useEffect(() => {
    let active = true;
    const artUrl = playback?.track?.albumArtUrl;
    extractAlbumPalette(artUrl).then((colors) => {
      if (active) setPalette(colors);
    });
    return () => {
      active = false;
    };
  }, [playback?.track?.albumArtUrl]);

  if (!token) {
    return (
      <div className="min-h-screen bg-transparent p-4 flex items-center justify-center">
        <div className="rounded-xl bg-zinc-950/90 border border-zinc-800 px-4 py-3 text-xs text-zinc-300">
          Missing overlay token. Copy your unique OBS Overlay URL from the Dashboard.
        </div>
      </div>
    );
  }

  const track = playback?.track;
  if (!track) {
    return <div className="min-h-screen bg-transparent" />;
  }

  const preset = queryPreset || playback?.overlayPreset || 'modern';
  const queryNext = searchParams.get('next');
  const rawNextQueue =
    playback?.nextQueue || (playback?.nextRequest ? [playback.nextRequest] : []);
  const nextQueue =
    queryNext !== null
      ? rawNextQueue.slice(0, Math.min(Math.max(0, Number.parseInt(queryNext, 10) || 0), 4))
      : rawNextQueue.slice(0, 4);

  const pct =
    track.durationMs > 0 ? Math.min(100, Math.round((progressMs / track.durationMs) * 100)) : 0;

  const NextQueueBlock = ({ variant = 'card' }) => {
    if (nextQueue.length === 0) return null;

    if (variant === 'minimal') {
      return (
        <div className="mt-2 space-y-1 drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
          {nextQueue.map((item, idx) => (
            <div key={item.id} className="flex items-center justify-between gap-2 text-[11px]">
              <span className="text-zinc-200/90 truncate">
                <span className="text-white font-semibold mr-1.5">
                  {idx === 0 ? 'NEXT:' : `#${idx + 1}:`}
                </span>
                {item.track_name} — {item.artist_name}
              </span>
              <span className="text-zinc-300/80 shrink-0">@{item.requester_display}</span>
            </div>
          ))}
        </div>
      );
    }

    if (variant === 'bar') {
      return (
        <div
          style={{
            backgroundColor: palette?.bg || 'rgba(24, 24, 27, 0.85)',
            borderColor: palette?.border || 'rgba(255, 255, 255, 0.1)',
          }}
          className="mt-1.5 rounded-xl border backdrop-blur-md px-3.5 py-2 space-y-1 shadow-lg transition-colors duration-700"
        >
          {nextQueue.map((item, idx) => (
            <div key={item.id} className="flex items-center justify-between gap-2 text-[11px]">
              <span
                style={{ color: palette?.trackText || '#ffffff' }}
                className="truncate"
              >
                <span
                  style={{ color: palette?.accent || '#f97316' }}
                  className="font-bold mr-1.5"
                >
                  {idx === 0 ? 'NEXT' : `#${idx + 1}`}
                </span>
                {item.track_name} • {item.artist_name}
              </span>
              <span
                style={{ color: palette?.artistText || 'rgba(244,244,245,0.75)' }}
                className="shrink-0"
              >
                @{item.requester_display}
              </span>
            </div>
          ))}
        </div>
      );
    }

    return (
      <div
        className={`px-3.5 py-2 border-t space-y-1 ${
          variant === 'neon' ? 'border-twitch-purple/25' : 'border-white/10'
        }`}
      >
        {nextQueue.map((item, idx) => (
          <div key={item.id} className="flex items-center justify-between gap-2 text-[11px]">
            <span className="text-zinc-300 truncate">
              <span
                className={`font-semibold mr-1.5 ${
                  variant === 'neon' ? 'text-spotify-green' : 'text-twitch-purple'
                }`}
              >
                {idx === 0 ? 'NEXT:' : `#${idx + 1}:`}
              </span>
              {item.track_name} — {item.artist_name}
            </span>
            <span className="text-zinc-500 shrink-0">@{item.requester_display}</span>
          </div>
        ))}
      </div>
    );
  };

  const Equalizer = ({ colorClass = 'bg-spotify-green' }) =>
    playback.isPlaying ? (
      <div className="flex items-end gap-0.5 h-3 shrink-0" aria-hidden="true">
        <span className={`w-0.5 h-full ${colorClass} rounded-full origin-bottom animate-pulseBar1`} />
        <span className={`w-0.5 h-full ${colorClass} rounded-full origin-bottom animate-pulseBar2`} />
        <span className={`w-0.5 h-full ${colorClass} rounded-full origin-bottom animate-pulseBar3`} />
      </div>
    ) : null;

  // Preset 1: Minimal Bar (Single-line Title • Artist + inline progress pill with dynamic album color)
  if (preset === 'bar') {
    return (
      <div className="min-h-screen bg-transparent p-4 flex items-end justify-start">
        <div key={track.id} className="animate-slideUpFade w-[420px]">
          <div
            style={{
              backgroundColor: palette?.bg || 'rgba(24, 24, 27, 0.9)',
              borderColor: palette?.border || 'rgba(255, 255, 255, 0.12)',
            }}
            className="rounded-xl border backdrop-blur-md px-4 py-2.5 shadow-xl flex items-center justify-between gap-4 transition-colors duration-700"
          >
            <div className="min-w-0 flex-1 flex items-center gap-1.5 overflow-hidden">
              <span
                style={{ color: palette?.trackText || '#ffffff' }}
                className="text-sm font-bold truncate transition-colors duration-700"
              >
                {track.name}
              </span>
              <span
                style={{ color: palette?.artistText || 'rgba(244,244,245,0.8)' }}
                className="text-xs shrink-0"
              >
                •
              </span>
              <span
                style={{ color: palette?.artistText || 'rgba(244,244,245,0.85)' }}
                className="text-sm font-normal truncate transition-colors duration-700"
              >
                {track.artists}
              </span>
            </div>
            <div className="h-2.5 w-24 rounded-full bg-black/30 overflow-hidden shrink-0">
              <div
                style={{
                  width: `${pct}%`,
                  backgroundColor: palette?.accent || '#f97316',
                }}
                className="h-full rounded-full transition-all duration-700"
              />
            </div>
          </div>
          <NextQueueBlock variant="bar" />
        </div>
      </div>
    );
  }

  // Preset 2: Minimal (Ultra-clean borderless typography + small art)
  if (preset === 'minimal') {
    return (
      <div className="min-h-screen bg-transparent p-4 flex items-end justify-start">
        <div key={track.id} className="animate-slideUpFade w-[380px]">
          <div className="flex items-center gap-3 drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
            {track.albumArtUrl && (
              <img
                src={track.albumArtUrl}
                alt={track.name}
                className="h-11 w-11 rounded-lg object-cover shrink-0 shadow-md"
              />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <Equalizer colorClass="bg-white" />
                <h1 className="text-sm font-semibold text-white truncate">{track.name}</h1>
              </div>
              <p className="text-xs text-zinc-200/90 truncate">{track.artists}</p>
              {track.durationMs > 0 && (
                <div className="mt-1.5 h-0.5 w-36 rounded-full bg-white/25 overflow-hidden">
                  <div
                    className="h-full bg-white transition-all duration-700"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              )}
            </div>
          </div>
          <NextQueueBlock variant="minimal" />
        </div>
      </div>
    );
  }

  // Preset 3: Compact Card (Square art left, Title/Artist + timestamps right, full-width bottom progress bar)
  if (preset === 'compact') {
    return (
      <div className="min-h-screen bg-transparent p-4 flex items-end justify-start">
        <div
          key={track.id}
          style={{
            backgroundColor: palette?.bg || 'rgba(18, 18, 22, 0.9)',
            borderColor: palette?.border || 'rgba(255, 255, 255, 0.12)',
          }}
          className="animate-slideUpFade w-[360px] rounded-xl border backdrop-blur-md overflow-hidden shadow-2xl transition-colors duration-700"
        >
          <div className="p-3 flex items-center gap-3">
            {/* Spinning Vinyl Record (plays when playing, pauses when paused) */}
            <div
              className={`relative h-14 w-14 rounded-full shrink-0 flex items-center justify-center bg-zinc-950 border border-white/15 shadow-lg ${
                playback.isPlaying ? 'animate-[spin_6s_linear_infinite]' : ''
              }`}
              style={{
                backgroundImage:
                  'repeating-radial-gradient(circle at center, rgba(255,255,255,0.06) 0px, rgba(255,255,255,0.06) 1px, transparent 1px, transparent 4px)',
              }}
            >
              <div className="h-9 w-9 rounded-full overflow-hidden border border-white/20 flex items-center justify-center bg-zinc-900">
                {track.albumArtUrl ? (
                  <img src={track.albumArtUrl} alt={track.name} className="h-full w-full object-cover" />
                ) : (
                  <Disc3 className="h-5 w-5 text-zinc-500" />
                )}
              </div>
              <div className="absolute h-2.5 w-2.5 rounded-full bg-zinc-950 border border-white/30 shadow-inner" />
            </div>

            <div className="min-w-0 flex-1 flex flex-col justify-between h-14 py-0.5">
              <div>
                <div className="flex items-center gap-1.5">
                  <Equalizer colorClass="bg-white" />
                  <h1
                    style={{ color: palette?.trackText || '#ffffff' }}
                    className="text-sm font-bold truncate"
                  >
                    {track.name}
                  </h1>
                </div>
                <p
                  style={{ color: palette?.artistText || 'rgba(244,244,245,0.8)' }}
                  className="text-xs truncate"
                >
                  {track.artists}
                </p>
              </div>

              <div
                style={{ color: palette?.artistText || 'rgba(244,244,245,0.7)' }}
                className="flex items-center justify-between text-[10px] font-mono"
              >
                <span>{formatDuration(progressMs)}</span>
                <span>{track.durationMs > 0 ? formatDuration(track.durationMs) : '--:--'}</span>
              </div>
            </div>
          </div>

          <div className="h-1 w-full bg-black/30">
            <div
              style={{
                width: `${pct}%`,
                backgroundColor: palette?.accent || '#1DB954',
              }}
              className="h-full transition-all duration-700"
            />
          </div>
          <NextQueueBlock variant="card" />
        </div>
      </div>
    );
  }

  // Preset 3: Neon Glow (Twitch + Spotify)
  if (preset === 'neon') {
    return (
      <div className="min-h-screen bg-transparent p-4 flex items-end justify-start">
        <div
          key={track.id}
          className="animate-slideUpFade w-[390px] rounded-2xl border border-twitch-purple/60 bg-zinc-950/90 overflow-hidden shadow-[0_0_24px_rgba(145,70,255,0.35)]"
        >
          <div className="p-3.5 flex items-center gap-3.5">
            <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-spotify-green/50 shadow-[0_0_12px_rgba(29,185,84,0.3)]">
              {track.albumArtUrl ? (
                <img src={track.albumArtUrl} alt={track.name} className="h-full w-full object-cover" />
              ) : (
                <div className="h-full w-full bg-zinc-900 flex items-center justify-center">
                  <Disc3 className="h-7 w-7 text-zinc-600" />
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <Equalizer colorClass="bg-twitch-purple" />
                <h1 className="text-sm font-bold text-white truncate">{track.name}</h1>
              </div>
              <p className="text-xs text-zinc-300 truncate mt-0.5">{track.artists}</p>
              <div className="mt-2.5 h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-spotify-green to-twitch-purple shadow-[0_0_8px_rgba(29,185,84,0.8)] transition-all duration-700"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          </div>
          <NextQueueBlock variant="neon" />
        </div>
      </div>
    );
  }

  // Preset 5 (Default): Modern Glass Card
  return (
    <div className="min-h-screen bg-transparent p-4 flex items-end justify-start">
      <div
        key={track.id}
        className="animate-slideUpFade w-[390px] rounded-2xl border border-white/10 bg-zinc-950/85 backdrop-blur-xl overflow-hidden shadow-2xl"
      >
        <div className="p-3.5 flex items-center gap-3.5">
          <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-white/10 shadow-md">
            {track.albumArtUrl ? (
              <img
                src={track.albumArtUrl}
                alt={track.name}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="h-full w-full bg-zinc-900 flex items-center justify-center">
                <Disc3 className="h-7 w-7 text-zinc-600" />
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <Equalizer />
              <h1 className="text-sm font-bold text-white truncate">{track.name}</h1>
            </div>
            <p className="text-xs text-zinc-300 truncate mt-0.5">{track.artists}</p>

            <div className="mt-2.5 h-1 w-full rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-spotify-green to-twitch-purple transition-all duration-700"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        </div>

        <NextQueueBlock variant="card" />
      </div>
    </div>
  );
}
