import React from 'react';
import { Clock, Trash2, User } from 'lucide-react';
import { apiRequest, formatDuration, formatRelativeTime } from '../utils/api.js';

export default function QueueTab({ queue, history, onRefresh, onNotify }) {
  const handleRemove = async (id, title) => {
    try {
      await apiRequest(`/api/song-request/${id}`, { method: 'DELETE' });
      onNotify(`Removed "${title}" from pending queue.`, 'info');
      onRefresh();
    } catch (err) {
      onNotify(err.message, 'error');
    }
  };

  const handleClear = async () => {
    if (!window.confirm('Clear all pending song requests?')) return;
    try {
      const data = await apiRequest('/api/song-request/clear', { method: 'POST' });
      onNotify(`Cleared ${data.cleared} pending request(s).`, 'info');
      onRefresh();
    } catch (err) {
      onNotify(err.message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Pending Queue */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800">
          <div>
            <h2 className="text-base font-semibold text-white">
              Pending Song Requests ({queue.length})
            </h2>
            <p className="text-xs text-zinc-400">
              Tracks added to your Spotify playback queue by Twitch viewers
            </p>
          </div>
          {queue.length > 0 && (
            <button
              onClick={handleClear}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 px-3 py-1.5 text-xs font-medium text-rose-300 transition"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Pending
            </button>
          )}
        </div>

        {queue.length === 0 ? (
          <div className="p-8 text-center text-sm text-zinc-500">
            No pending song requests. Viewers can request songs in Twitch chat with{' '}
            <code className="text-zinc-300">!sr &lt;Spotify track URL&gt;</code>.
          </div>
        ) : (
          <div className="divide-y divide-zinc-800/80">
            {queue.map((item, idx) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-zinc-800/40 transition"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <span className="text-xs font-mono text-zinc-500 w-5 text-right shrink-0">
                    {idx + 1}
                  </span>
                  {item.album_art_url && (
                    <img
                      src={item.album_art_url}
                      alt={item.track_name}
                      className="h-11 w-11 rounded-lg object-cover shrink-0 border border-zinc-800"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase shrink-0 ${
                          item.provider === 'youtube'
                            ? 'bg-rose-500/20 text-rose-400'
                            : 'bg-spotify-green/20 text-spotify-green'
                        }`}
                      >
                        {item.provider === 'youtube' ? 'YT' : 'Spotify'}
                      </span>
                      <p className="text-sm font-medium text-white truncate">{item.track_name}</p>
                    </div>
                    <p className="text-xs text-zinc-400 truncate">
                      {item.artist_name}
                      {item.duration_ms > 0 ? ` • ${formatDuration(item.duration_ms)}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right hidden sm:block">
                    <p className="text-xs font-medium text-twitch-purple inline-flex items-center gap-1">
                      <User className="h-3 w-3" />@{item.requester_display}
                    </p>
                    <p className="text-[11px] text-zinc-500 flex items-center justify-end gap-1">
                      <Clock className="h-3 w-3" />
                      {formatRelativeTime(item.requested_at)}
                    </p>
                  </div>
                  <button
                    onClick={() => handleRemove(item.id, item.track_name)}
                    className="rounded-lg p-2 text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 transition"
                    title="Remove from queue"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Request History */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-800">
          <h2 className="text-base font-semibold text-white">Recent Request History</h2>
          <p className="text-xs text-zinc-400">Latest 50 requests across all statuses</p>
        </div>

        {history.length === 0 ? (
          <div className="p-8 text-center text-sm text-zinc-500">No request history yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-zinc-950/60 text-zinc-400 uppercase">
                <tr>
                  <th className="px-5 py-3 font-medium">Track</th>
                  <th className="px-4 py-3 font-medium">Requested By</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 font-medium text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {history.map((row) => (
                  <tr key={row.id} className="hover:bg-zinc-800/30">
                    <td className="px-5 py-3">
                      <p className="font-medium text-zinc-100">{row.track_name}</p>
                      <p className="text-zinc-500">{row.artist_name}</p>
                    </td>
                    <td className="px-4 py-3 text-zinc-300">@{row.requester_display}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ${
                          row.status === 'playing'
                            ? 'bg-spotify-green/15 text-spotify-green'
                            : row.status === 'pending'
                            ? 'bg-amber-500/15 text-amber-300'
                            : row.status === 'played'
                            ? 'bg-zinc-700/60 text-zinc-300'
                            : 'bg-rose-500/15 text-rose-300'
                        }`}
                      >
                        {row.status}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right text-zinc-500">
                      {formatRelativeTime(row.requested_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

