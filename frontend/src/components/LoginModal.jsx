import React from 'react';
import { Music2, Sparkles } from 'lucide-react';

export default function LoginModal({ authError }) {
  const handleTwitchLogin = () => {
    window.location.href = '/api/auth/twitch';
  };

  return (
    <div className="min-h-screen bg-zinc-950 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/90 p-8 shadow-2xl space-y-6">
        <div className="flex items-center gap-3">
          <div className="h-12 w-12 rounded-xl bg-gradient-to-br from-spotify-green to-twitch-purple flex items-center justify-center shadow-lg">
            <Music2 className="h-6 w-6 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white">1st Redeemer &amp; Spotify Auto Queue</h1>
            <p className="text-xs text-zinc-400">
              Channel Points &amp; Chat Song Requests
            </p>
          </div>
        </div>

        <p className="text-sm text-zinc-300 leading-relaxed">
          Connect your Twitch channel and Spotify Premium account so viewers can redeem Channel
          Points with a Spotify track link and queue songs automatically.
        </p>

        {authError && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
            Login error: {authError}
          </div>
        )}

        <button
          onClick={handleTwitchLogin}
          className="w-full inline-flex items-center justify-center gap-2.5 rounded-xl bg-twitch-purple hover:bg-twitch-purpleHover text-white font-semibold py-3 text-sm transition shadow-lg"
        >
          <Sparkles className="h-4 w-4" />
          Sign in with Twitch
        </button>

        <p className="text-[11px] text-center text-zinc-500">
          Powered by Cloudflare Workers, D1 &amp; Twitch EventSub
        </p>

        <div className="pt-3 border-t border-zinc-800/80 text-center text-[11px] text-zinc-400 flex items-center justify-center gap-2 flex-wrap">
          <span>Created by</span>
          <a
            href="https://www.twitch.tv/remem3er_"
            target="_blank"
            rel="noreferrer"
            className="text-twitch-purple hover:text-twitch-purpleHover font-medium transition"
          >
            remem3er_ (Twitch)
          </a>
          <span className="text-zinc-600">•</span>
          <span>
            Discord: <span className="text-zinc-200 font-medium">_flos01</span>
          </span>
          <span className="text-zinc-600">•</span>
          <a
            href="https://discord.com/invite/5C2QyGH8MV"
            target="_blank"
            rel="noreferrer"
            className="text-indigo-400 hover:text-indigo-300 font-medium transition"
          >
            Discord Server
          </a>
        </div>
      </div>
    </div>
  );
}
