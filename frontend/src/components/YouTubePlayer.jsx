import React, { useEffect, useRef, useState } from 'react';
import { SkipForward, Youtube } from 'lucide-react';
import { apiRequest } from '../utils/api.js';

let ytApiPromise = null;
function loadYouTubeIframeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve) => {
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevReady?.();
      resolve(window.YT);
    };
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(tag);
  });
  return ytApiPromise;
}

export default function YouTubePlayer({ queue, onRefresh }) {
  const youtubeQueue = queue.filter((item) => item.provider === 'youtube');
  const [currentItem, setCurrentItem] = useState(null);
  const playerContainerRef = useRef(null);
  const playerRef = useRef(null);
  const currentItemRef = useRef(null);
  currentItemRef.current = currentItem;

  const syncState = async (item, isPlaying, ended = false) => {
    if (!item) return;
    const player = playerRef.current;
    const progressMs = player?.getCurrentTime ? player.getCurrentTime() * 1000 : 0;
    const durationMs = player?.getDuration ? player.getDuration() * 1000 : 0;
    try {
      await apiRequest('/api/youtube/state', {
        method: 'POST',
        body: JSON.stringify({
          requestId: item.id,
          isPlaying,
          progressMs,
          durationMs,
          ended,
        }),
      });
    } catch {
      // ignore transient sync error
    }
  };

  // Auto-pick next pending YouTube request when idle
  useEffect(() => {
    if (!currentItem && youtubeQueue.length > 0) {
      setCurrentItem(youtubeQueue[0]);
    }
  }, [currentItem, youtubeQueue]);

  // Initialize / load video in YouTube IFrame Player
  useEffect(() => {
    if (!currentItem) return;

    let cancelled = false;
    loadYouTubeIframeApi().then((YT) => {
      if (cancelled || !playerContainerRef.current) return;

      if (playerRef.current?.loadVideoById) {
        playerRef.current.loadVideoById(currentItem.track_id);
        syncState(currentItem, true, false);
        return;
      }

      playerRef.current = new YT.Player(playerContainerRef.current, {
        videoId: currentItem.track_id,
        width: '100%',
        height: '100%',
        playerVars: {
          autoplay: 1,
          rel: 0,
        },
        events: {
          onReady: (e) => {
            e.target.playVideo();
            syncState(currentItemRef.current, true, false);
          },
          onStateChange: async (e) => {
            const item = currentItemRef.current;
            if (!item) return;
            if (e.data === YT.PlayerState.PLAYING) {
              await syncState(item, true, false);
            } else if (e.data === YT.PlayerState.PAUSED) {
              await syncState(item, false, false);
            } else if (e.data === YT.PlayerState.ENDED) {
              await syncState(item, false, true);
              setCurrentItem(null);
              onRefresh();
            }
          },
        },
      });
    });

    return () => {
      cancelled = true;
    };
  }, [currentItem?.id]);

  // Heartbeat progress sync every 4 seconds while a YouTube track is active
  useEffect(() => {
    if (!currentItem) return;
    const timer = setInterval(() => {
      const player = playerRef.current;
      const state = player?.getPlayerState?.();
      const isPlaying = state === 1;
      syncState(currentItemRef.current, isPlaying, false);
    }, 4000);
    return () => clearInterval(timer);
  }, [currentItem?.id]);

  const handleSkipYouTube = async () => {
    if (!currentItem) return;
    await syncState(currentItem, false, true);
    playerRef.current?.stopVideo?.();
    setCurrentItem(null);
    onRefresh();
  };

  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <Youtube className="h-5 w-5 text-rose-500" />
          <div>
            <h2 className="text-sm font-semibold text-white">YouTube Queue Player</h2>
            <p className="text-xs text-zinc-400">
              {currentItem
                ? `Playing: ${currentItem.track_name} (requested by @${currentItem.requester_display})`
                : `${youtubeQueue.length} YouTube track(s) waiting in queue`}
            </p>
          </div>
        </div>
        {currentItem && (
          <button
            onClick={handleSkipYouTube}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-100 transition"
          >
            <SkipForward className="h-3.5 w-3.5" />
            Skip YouTube
          </button>
        )}
      </div>

      {currentItem ? (
        <div className="aspect-video w-full max-w-xl rounded-xl overflow-hidden border border-zinc-800 bg-black">
          <div ref={playerContainerRef} className="w-full h-full" />
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-950/50 py-6 text-center text-xs text-zinc-500">
          Keep this Dashboard tab open when playing YouTube requests. The next YouTube link will
          auto-play here and sync to your OBS Overlay.
        </div>
      )}
    </div>
  );
}

