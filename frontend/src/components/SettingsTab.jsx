import React, { useEffect, useState } from 'react';
import { Copy, Eye, EyeOff, Save, ShieldBan, ShieldCheck, Sparkles, Trash2 } from 'lucide-react';
import { apiRequest } from '../utils/api.js';

const OVERLAY_PRESETS = [
  { id: 'bar', name: 'Minimal Bar', desc: 'Single-line title • artist with inline progress pill' },
  { id: 'modern', name: 'Modern Glass', desc: 'Frosted dark card with album art & Next Up' },
  { id: 'minimal', name: 'Minimal', desc: 'Clean borderless text + small art, zero box' },
  { id: 'compact', name: 'Compact', desc: 'Square art, title/artist, timestamps & bottom bar' },
  { id: 'neon', name: 'Neon Glow', desc: 'Twitch purple & Spotify green neon border' },
];

export default function SettingsTab({ channel, spotifyStatus, settings, userRules, onRefresh, onNotify }) {
  const [form, setForm] = useState(settings || {});
  const [saving, setSaving] = useState(false);
  const [ruleUser, setRuleUser] = useState('');
  const [ruleType, setRuleType] = useState('deny');
  const [ruleNote, setRuleNote] = useState('');
  const [customClientId, setCustomClientId] = useState('');
  const [customClientSecret, setCustomClientSecret] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [copiedRedirect, setCopiedRedirect] = useState(false);
  const [savingSpotifyApp, setSavingSpotifyApp] = useState(false);

  useEffect(() => {
    if (spotifyStatus?.customClientId) {
      setCustomClientId(spotifyStatus.customClientId);
    }
  }, [spotifyStatus?.customClientId]);

  useEffect(() => {
    if (settings) setForm(settings);
  }, [settings]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      onNotify('Settings saved.', 'success');
      onRefresh();
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddRule = async (e) => {
    e.preventDefault();
    if (!ruleUser.trim()) return;
    try {
      await apiRequest('/api/song-request/user-rules', {
        method: 'POST',
        body: JSON.stringify({ userLogin: ruleUser.trim(), rule: ruleType, note: ruleNote.trim() }),
      });
      setRuleUser('');
      setRuleNote('');
      onNotify('User rule updated.', 'success');
      onRefresh();
    } catch (err) {
      onNotify(err.message, 'error');
    }
  };

  const handleDeleteRule = async (userLogin) => {
    try {
      await apiRequest('/api/song-request/user-rules', {
        method: 'POST',
        body: JSON.stringify({ userLogin, rule: 'clear' }),
      });
      onNotify(`Removed rule for @${userLogin}`, 'info');
      onRefresh();
    } catch (err) {
      onNotify(err.message, 'error');
    }
  };

  const handleSaveCustomSpotifyApp = async (e) => {
    e.preventDefault();
    if (!customClientId.trim() || !customClientSecret.trim()) {
      onNotify('Please enter both Spotify Client ID and Client Secret.', 'error');
      return;
    }
    setSavingSpotifyApp(true);
    try {
      await apiRequest('/api/spotify/custom-app', {
        method: 'PUT',
        body: JSON.stringify({ clientId: customClientId.trim(), clientSecret: customClientSecret.trim() }),
      });
      setCustomClientSecret('');
      setShowSecret(false);
      onNotify('Saved custom Spotify App! Please click Connect Spotify in Overview.', 'success');
      onRefresh();
    } catch (err) {
      onNotify(err.message || 'Failed to save custom Spotify credentials.', 'error');
    } finally {
      setSavingSpotifyApp(false);
    }
  };

  const handleResetCustomSpotifyApp = async () => {
    setSavingSpotifyApp(true);
    try {
      await apiRequest('/api/spotify/custom-app', {
        method: 'PUT',
        body: JSON.stringify({ clear: true }),
      });
      setCustomClientId('');
      setCustomClientSecret('');
      onNotify('Reverted to default Spotify App.', 'info');
      onRefresh();
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setSavingSpotifyApp(false);
    }
  };

  const handleSelectPreset = async (preset) => {
    setForm((prev) => ({ ...prev, overlay_preset: preset.id }));
    try {
      await apiRequest('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({ overlay_preset: preset.id }),
      });
      onNotify(`OBS Overlay switched to ${preset.name}!`, 'success');
      onRefresh();
    } catch (err) {
      onNotify(err.message, 'error');
    }
  };

  const handleSelectNextCount = async (count) => {
    const showNext = count > 0;
    setForm((prev) => ({
      ...prev,
      overlay_show_next: showNext,
      overlay_next_count: count > 0 ? count : prev.overlay_next_count || 1,
    }));
    try {
      await apiRequest('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          overlay_show_next: showNext,
          overlay_next_count: count,
        }),
      });
      onNotify(
        count === 0
          ? 'Hidden Next Queue on OBS Overlay.'
          : `OBS Overlay will show next ${count} song(s).`,
        'success'
      );
      onRefresh();
    } catch (err) {
      onNotify(err.message, 'error');
    }
  };

  const toggle = (key) => setForm((prev) => ({ ...prev, [key]: !prev[key] }));

  return (
    <div className="space-y-6">
      <form onSubmit={handleSave} className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6 space-y-6">
        <div>
          <h2 className="text-base font-semibold text-white">Song Request Rules &amp; Limits</h2>
          <p className="text-xs text-zinc-400">
            Configure Channel Points redemption behavior, cooldowns, queue limits, and duplicate protection.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1.5">
              Accepted Music Providers
            </label>
            <select
              value={form.allowed_provider ?? 'both'}
              onChange={(e) => setForm({ ...form, allowed_provider: e.target.value })}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-sm text-white focus:border-spotify-green focus:outline-none"
            >
              <option value="both">Both Spotify &amp; YouTube</option>
              <option value="youtube">YouTube Only (No Spotify Premium needed)</option>
              <option value="spotify">Spotify Only</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1.5">
              Max Pending Requests per User
            </label>
            <input
              type="number"
              min="1"
              max="20"
              value={form.max_requests_per_user ?? 1}
              onChange={(e) => setForm({ ...form, max_requests_per_user: Number(e.target.value) })}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-sm text-white focus:border-spotify-green focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1.5">
              User Cooldown (seconds)
            </label>
            <input
              type="number"
              min="0"
              max="3600"
              value={form.user_cooldown_seconds ?? 30}
              onChange={(e) => setForm({ ...form, user_cooldown_seconds: Number(e.target.value) })}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-sm text-white focus:border-spotify-green focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1.5">
              Max Total Pending Requests
            </label>
            <input
              type="number"
              min="1"
              max="200"
              value={form.max_pending_requests ?? 25}
              onChange={(e) => setForm({ ...form, max_pending_requests: Number(e.target.value) })}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-sm text-white focus:border-spotify-green focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1.5">
              Skip Vote Threshold (Fossabot !skip)
            </label>
            <input
              type="number"
              min="1"
              max="50"
              value={form.skip_vote_threshold ?? 3}
              onChange={(e) => setForm({ ...form, skip_vote_threshold: Number(e.target.value) })}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-sm text-white focus:border-spotify-green focus:outline-none"
            />
          </div>
        </div>

        <div className="space-y-3 pt-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-twitch-purple" />
              <span className="text-xs font-semibold text-white">OBS Overlay Preset</span>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-zinc-400 mr-1">Next Queue Below:</span>
              {[0, 1, 2, 3, 4].map((count) => {
                const activeCount = form.overlay_show_next ? Number(form.overlay_next_count ?? 1) : 0;
                const active = activeCount === count;
                return (
                  <button
                    key={count}
                    type="button"
                    onClick={() => handleSelectNextCount(count)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-medium border transition ${
                      active
                        ? 'border-twitch-purple bg-twitch-purple/20 text-white'
                        : 'border-zinc-800 bg-zinc-950/60 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                    }`}
                  >
                    {count === 0 ? 'Off' : `${count}`}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {OVERLAY_PRESETS.map((preset) => {
              const selected = (form.overlay_preset || 'modern') === preset.id;
              const presetUrl = channel?.overlayToken
                ? `${window.location.origin}/overlay/${channel.overlayToken}?preset=${preset.id}`
                : '';
              return (
                <div
                  key={preset.id}
                  onClick={() => handleSelectPreset(preset)}
                  className={`rounded-xl border p-3.5 cursor-pointer transition ${
                    selected
                      ? 'border-spotify-green bg-spotify-green/10'
                      : 'border-zinc-800 bg-zinc-950/60 hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white">{preset.name}</span>
                    {presetUrl && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          navigator.clipboard.writeText(presetUrl);
                          onNotify(`Copied ${preset.name} OBS URL!`, 'success');
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-200"
                      >
                        <Copy className="h-3 w-3" />
                        Copy URL
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-zinc-400 mt-1">{preset.desc}</p>
                </div>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
          {[
            ['requests_enabled', 'Enable All Song Requests'],
            ['channel_points_enabled', 'Enable Channel Points Auto-Queue'],
            ['auto_refund_on_error', 'Auto-Refund Points on Invalid/Duplicate Song'],
            ['prevent_duplicates', 'Prevent Duplicate Tracks in Queue'],
            ['mod_bypass_limits', 'Moderators Bypass Cooldown & Limits'],
            ['allow_explicit', 'Allow Explicit Tracks'],
            ['overlay_show_next', 'Show Next Requested Song on OBS Overlay'],
            ['fossabot_enabled', 'Enable Optional Fossabot Chat Commands'],
          ].map(([key, label]) => (
            <label
              key={key}
              className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950/60 px-4 py-3 cursor-pointer hover:border-zinc-700"
            >
              <span className="text-xs font-medium text-zinc-200">{label}</span>
              <input
                type="checkbox"
                checked={Boolean(form[key])}
                onChange={() => toggle(key)}
                className="h-4 w-4 accent-spotify-green rounded"
              />
            </label>
          ))}
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-spotify-green hover:bg-spotify-greenHover px-5 py-2.5 text-sm font-semibold text-black transition disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>

      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6 space-y-4">
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div>
            <h2 className="text-base font-semibold text-white">
              Custom Spotify Developer App (Optional)
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Use your own Spotify App Client ID &amp; Secret to bypass the default 25-user limit.
            </p>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-medium shrink-0 ${
              spotifyStatus?.usingCustomApp
                ? 'bg-spotify-green/15 text-spotify-green'
                : 'bg-zinc-800 text-zinc-400'
            }`}
          >
            {spotifyStatus?.usingCustomApp ? 'Using Custom App' : 'Using Default App'}
          </span>
        </div>

        <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 px-3.5 py-2.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="block text-[10px] uppercase tracking-wider text-zinc-500">
              Spotify Redirect URI
            </span>
            <code className="text-xs text-zinc-200 break-all">
              https://twitch-spotify-queue.imm28653.workers.dev/api/spotify/callback
            </code>
          </div>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(
                'https://twitch-spotify-queue.imm28653.workers.dev/api/spotify/callback'
              );
              setCopiedRedirect(true);
              onNotify('Copied Spotify Redirect URI!', 'success');
              setTimeout(() => setCopiedRedirect(false), 1800);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 px-2.5 py-1 text-xs text-zinc-200 shrink-0"
          >
            <Copy className="h-3.5 w-3.5" />
            {copiedRedirect ? 'Copied' : 'Copy'}
          </button>
        </div>

        <form onSubmit={handleSaveCustomSpotifyApp} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="text"
            value={customClientId}
            onChange={(e) => setCustomClientId(e.target.value)}
            placeholder="Your Spotify Client ID"
            className="rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-sm text-white placeholder-zinc-500 focus:border-spotify-green focus:outline-none"
          />
          <div className="relative">
            <input
              type={showSecret ? 'text' : 'password'}
              value={customClientSecret}
              onChange={(e) => setCustomClientSecret(e.target.value)}
              placeholder="Your Spotify Client Secret"
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 pl-3.5 pr-10 py-2 text-sm text-white placeholder-zinc-500 focus:border-spotify-green focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowSecret((prev) => !prev)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-200 p-1"
              aria-label={showSecret ? 'Hide Client Secret' : 'Show Client Secret'}
            >
              {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          <div className="sm:col-span-2 flex items-center gap-2 justify-end">
            {spotifyStatus?.usingCustomApp && (
              <button
                type="button"
                onClick={handleResetCustomSpotifyApp}
                disabled={savingSpotifyApp}
                className="rounded-xl border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 px-4 py-2 text-xs font-medium text-zinc-200 transition"
              >
                Clear Credentials
              </button>
            )}
            <button
              type="submit"
              disabled={savingSpotifyApp}
              className="rounded-xl bg-spotify-green hover:bg-spotify-greenHover px-4 py-2 text-xs font-semibold text-black transition disabled:opacity-50"
            >
              {savingSpotifyApp ? 'Saving...' : 'Save Custom Spotify App'}
            </button>
          </div>
        </form>
      </div>

      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-white">Twitch User Access Rules</h2>
          <p className="text-xs text-zinc-400">
            Explicitly allow (VIP bypass) or deny specific Twitch usernames from requesting songs.
          </p>
        </div>

        <form onSubmit={handleAddRule} className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={ruleUser}
            onChange={(e) => setRuleUser(e.target.value)}
            placeholder="Twitch username (lowercase)"
            className="flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-sm text-white placeholder-zinc-500 focus:border-spotify-green focus:outline-none"
          />
          <select
            value={ruleType}
            onChange={(e) => setRuleType(e.target.value)}
            className="rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-sm text-white focus:border-spotify-green focus:outline-none"
          >
            <option value="deny">Deny (Block)</option>
            <option value="allow">Allow (Bypass Limits)</option>
          </select>
          <input
            type="text"
            value={ruleNote}
            onChange={(e) => setRuleNote(e.target.value)}
            placeholder="Optional note"
            className="flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-sm text-white placeholder-zinc-500 focus:border-spotify-green focus:outline-none"
          />
          <button
            type="submit"
            className="rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 px-4 py-2 text-sm font-medium text-white transition"
          >
            Add Rule
          </button>
        </form>

        {userRules.length > 0 && (
          <div className="divide-y divide-zinc-800 rounded-xl border border-zinc-800 bg-zinc-950/60">
            {userRules.map((r) => (
              <div key={r.user_login} className="flex items-center justify-between px-4 py-2.5 text-xs">
                <div className="flex items-center gap-2.5">
                  {r.rule === 'allow' ? (
                    <ShieldCheck className="h-4 w-4 text-spotify-green" />
                  ) : (
                    <ShieldBan className="h-4 w-4 text-rose-400" />
                  )}
                  <span className="font-medium text-white">@{r.user_login}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] uppercase font-semibold ${
                      r.rule === 'allow'
                        ? 'bg-spotify-green/15 text-spotify-green'
                        : 'bg-rose-500/15 text-rose-300'
                    }`}
                  >
                    {r.rule}
                  </span>
                  {r.note && <span className="text-zinc-500">— {r.note}</span>}
                </div>
                <button
                  onClick={() => handleDeleteRule(r.user_login)}
                  className="text-zinc-500 hover:text-rose-400 p-1"
                  title="Remove rule"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
