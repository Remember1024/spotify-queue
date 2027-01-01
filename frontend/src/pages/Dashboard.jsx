import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Copy,
  Crown,
  ExternalLink,
  LayoutDashboard,
  ListMusic,
  LogOut,
  Music2,
  Settings,
} from 'lucide-react';
import { apiRequest } from '../utils/api.js';
import LoginModal from '../components/LoginModal.jsx';
import OverviewTab from '../components/OverviewTab.jsx';
import QueueTab from '../components/QueueTab.jsx';
import SettingsTab from '../components/SettingsTab.jsx';
import StatusTab from '../components/StatusTab.jsx';
import FirstRedeemerTab from '../components/FirstRedeemerTab.jsx';
import HelpGuideWidget from '../components/HelpGuideWidget.jsx';

const TABS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'queue', label: 'Queue & History', icon: ListMusic },
  { id: 'first-redeemer', label: '1st Redeemer', icon: Crown },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'status', label: 'System Status', icon: Activity },
];

export default function Dashboard() {
  const [auth, setAuth] = useState({ checked: false, authenticated: false, channel: null });
  const [authError, setAuthError] = useState('');
  const [activeTab, setActiveTab] = useState('overview');
  const [spotifyStatus, setSpotifyStatus] = useState(null);
  const [playback, setPlayback] = useState(null);
  const [queue, setQueue] = useState([]);
  const [history, setHistory] = useState([]);
  const [settings, setSettings] = useState(null);
  const [userRules, setUserRules] = useState([]);
  const [health, setHealth] = useState(null);
  const [toast, setToast] = useState(null);

  const notify = useCallback((message, type = 'info') => {
    setToast({ message, type, id: Date.now() });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4000);
  }, []);

  const checkAuth = useCallback(async () => {
    try {
      const me = await apiRequest('/api/auth/me');
      setAuth({
        checked: true,
        authenticated: me.authenticated,
        channel: me.channel || null,
      });
    } catch {
      setAuth({ checked: true, authenticated: false, channel: null });
    }
  }, []);

  const fetchAll = useCallback(async (includeSlow = true) => {
    if (!auth.authenticated) return;
    try {
      const fastRequests = [
        apiRequest('/api/spotify/current'),
        apiRequest('/api/song-request/queue'),
        apiRequest('/api/song-request/history?limit=50'),
      ];
      if (includeSlow) {
        fastRequests.push(
          apiRequest('/api/spotify/status'),
          apiRequest('/api/settings'),
          apiRequest('/api/song-request/user-rules'),
          apiRequest('/api/health')
        );
      }
      const results = await Promise.all(fastRequests);
      setPlayback(results[0]);
      setQueue(results[1].queue || []);
      setHistory(results[2].history || []);
      if (includeSlow) {
        setSpotifyStatus(results[3]);
        setSettings(results[4].settings || null);
        setUserRules(results[5].rules || []);
        setHealth(results[6]);
      }
    } catch (err) {
      if (err.status === 401) {
        setAuth({ checked: true, authenticated: false, channel: null });
      }
    }
  }, [auth.authenticated]);

  useEffect(() => {
    checkAuth();
    const params = new URLSearchParams(window.location.search);
    if (params.get('spotify') === 'connected') {
      notify('Spotify account connected successfully!', 'success');
      window.history.replaceState({}, '', '/');
    } else if (params.get('spotify_error')) {
      notify(`Spotify error: ${params.get('spotify_error')}`, 'error');
      window.history.replaceState({}, '', '/');
    } else if (params.get('auth_error')) {
      setAuthError(params.get('auth_error'));
      window.history.replaceState({}, '', '/');
    }
  }, [checkAuth, notify]);

  useEffect(() => {
    if (!auth.authenticated) return;
    fetchAll(true);
    let tick = 0;
    const timer = setInterval(() => {
      tick += 1;
      fetchAll(tick % 4 === 0);
    }, 10000);
    return () => clearInterval(timer);
  }, [auth.authenticated, fetchAll]);

  const handleLogout = async () => {
    await apiRequest('/api/auth/logout', { method: 'POST' });
    setAuth({ checked: true, authenticated: false, channel: null });
  };

  const overlayUrl = auth.channel?.overlayToken
    ? `${window.location.origin}/overlay/${auth.channel.overlayToken}`
    : '';

  const copyOverlayUrl = async () => {
    if (!overlayUrl) return;
    await navigator.clipboard.writeText(overlayUrl);
    notify('Copied OBS Overlay URL!', 'success');
  };

  if (!auth.checked) {
    return (
      <div className="min-h-screen bg-zinc-950 flex items-center justify-center text-sm text-zinc-400">
        Loading...
      </div>
    );
  }

  if (!auth.authenticated) {
    return <LoginModal authError={authError} />;
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <header className="sticky top-0 z-20 border-b border-zinc-800/80 bg-zinc-950/85 backdrop-blur-md">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-spotify-green to-twitch-purple flex items-center justify-center">
              <Music2 className="h-5 w-5 text-white" />
            </div>
            <div>
              <h1 className="text-base font-bold text-white leading-tight">
                1st Redeemer &amp; Spotify Auto Queue
              </h1>
              <p className="text-[11px] text-zinc-400">
                Channel: <span className="text-twitch-purple font-medium">@{auth.channel?.displayName}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {overlayUrl && (
              <>
                <button
                  onClick={copyOverlayUrl}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 transition"
                  title="Copy your private OBS Overlay URL"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy OBS URL
                </button>
                <a
                  href={overlayUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 transition"
                >
                  Preview
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </>
            )}
            <div className="flex items-center gap-3 pl-2 ml-1 border-l border-zinc-800">
              <img
                src={
                  auth.channel?.avatarUrl ||
                  'https://static-cdn.jtvnw.net/user-default-pictures-uv/75305d54-c7cc-40d1-bbbb-6a3f15440b54-profile_image-70x70.png'
                }
                alt={auth.channel?.displayName || 'Twitch Avatar'}
                className="h-9 w-9 rounded-full object-cover border-2 border-twitch-purple shrink-0"
              />
              <div className="hidden sm:block leading-tight">
                <p className="text-xs font-bold text-white">{auth.channel?.displayName}</p>
                <p className="text-[11px] text-zinc-400">@{auth.channel?.login}</p>
              </div>
              <button
                onClick={handleLogout}
                className="px-2.5 py-1.5 text-xs font-medium text-zinc-400 hover:text-white transition"
              >
                Log out
              </button>
            </div>
          </div>
        </div>

        <div className="mx-auto max-w-6xl px-4 sm:px-6 flex gap-1 overflow-x-auto">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium border-b-2 transition whitespace-nowrap ${
                  active
                    ? 'border-spotify-green text-white'
                    : 'border-transparent text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Icon className="h-4 w-4" />
                {tab.label}
                {tab.id === 'queue' && queue.length > 0 && (
                  <span className="rounded-full bg-twitch-purple/25 text-twitch-purple px-2 py-0.5 text-[10px] font-bold">
                    {queue.length}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6 py-6">
        {activeTab === 'overview' && (
          <OverviewTab
            channel={auth.channel}
            spotifyStatus={spotifyStatus}
            playback={playback}
            queue={queue}
            onRefresh={() => {
              checkAuth();
              fetchAll();
            }}
            onNotify={notify}
          />
        )}
        {activeTab === 'queue' && (
          <QueueTab queue={queue} history={history} onRefresh={fetchAll} onNotify={notify} />
        )}
        {activeTab === 'first-redeemer' && (
          <FirstRedeemerTab channel={auth.channel} onNotify={notify} />
        )}
        {activeTab === 'settings' && (
          <SettingsTab
            channel={auth.channel}
            spotifyStatus={spotifyStatus}
            settings={settings}
            userRules={userRules}
            onRefresh={fetchAll}
            onNotify={notify}
          />
        )}
        {activeTab === 'status' && (
          <StatusTab health={health} spotifyStatus={spotifyStatus} channel={auth.channel} />
        )}
      </main>

      <footer className="mx-auto max-w-6xl px-4 sm:px-6 py-6 mt-4 border-t border-zinc-800/70 text-center text-xs text-zinc-500 flex items-center justify-center gap-2 flex-wrap">
        <span>Created by</span>
        <a
          href="https://www.twitch.tv/remem3er_"
          target="_blank"
          rel="noreferrer"
          className="text-twitch-purple hover:text-twitch-purpleHover font-medium transition"
        >
          remem3er_ (Twitch)
        </a>
        <span className="text-zinc-700">•</span>
        <span>
          Discord: <span className="text-zinc-300 font-medium">_flos01</span>
        </span>
        <span className="text-zinc-700">•</span>
        <a
          href="https://discord.com/invite/5C2QyGH8MV"
          target="_blank"
          rel="noreferrer"
          className="text-indigo-400 hover:text-indigo-300 font-medium transition"
        >
          Discord Server
        </a>
      </footer>

      {toast && (
        <div className="fixed bottom-20 right-5 z-50 max-w-sm rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3 text-xs font-medium text-white shadow-2xl">
          <span
            className={
              toast.type === 'error'
                ? 'text-rose-400'
                : toast.type === 'success'
                ? 'text-spotify-green'
                : 'text-zinc-200'
            }
          >
            {toast.message}
          </span>
        </div>
      )}
      <HelpGuideWidget />
    </div>
  );
}
