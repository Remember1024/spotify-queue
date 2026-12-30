import React, { useEffect, useState } from 'react';
import {
  Copy,
  Crown,
  ExternalLink,
  FlaskConical,
  Plus,
  RotateCcw,
  Save,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import { apiRequest } from '../utils/api.js';
import { FR_THEME_PRESETS, FirstRedeemerCard } from '../pages/FirstRedeemerOverlay.jsx';

const FONTS = ['Kanit', 'Prompt', 'Mitr', 'Chakra Petch', 'Sarabun', 'Outfit'];

export default function FirstRedeemerTab({ channel, onNotify }) {
  const [settings, setSettings] = useState(null);
  const [session, setSession] = useState(null);
  const [rewards, setRewards] = useState([]);
  const [newWord, setNewWord] = useState('');
  const [saving, setSaving] = useState(false);
  const [subscribing, setSubscribing] = useState(false);

  const loadData = async () => {
    try {
      const [frRes, rwRes] = await Promise.all([
        apiRequest('/api/first-redeemer'),
        apiRequest('/api/twitch/rewards').catch(() => ({ rewards: [] })),
      ]);
      setSettings(frRes.settings);
      setSession(frRes.session);
      setRewards(rwRes.rewards || []);
    } catch (err) {
      onNotify(err.message, 'error');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  if (!settings) {
    return (
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-8 text-center text-xs text-zinc-400">
        Loading First Redeemer settings...
      </div>
    );
  }

  const overlayToken = settings.legacyOverlayToken || channel?.overlayToken || '';
  const overlayUrl = overlayToken
    ? `${window.location.origin}/first-redeemer/${overlayToken}`
    : '';

  const handleSave = async (e) => {
    e?.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest('/api/first-redeemer/settings', {
        method: 'PUT',
        body: JSON.stringify(settings),
      });
      setSettings(res.settings);
      onNotify('Saved First Redeemer settings!', 'success');
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSubscribe = async () => {
    setSubscribing(true);
    try {
      const res = await apiRequest('/api/first-redeemer/subscribe', { method: 'POST' });
      onNotify(
        res.ok
          ? 'Subscribed to Twitch stream.online, stream.offline & redemptions!'
          : 'Subscribed with partial warnings.',
        res.ok ? 'success' : 'info'
      );
      loadData();
    } catch (err) {
      onNotify(err.message, 'error');
    } finally {
      setSubscribing(false);
    }
  };

  const handleTest = async () => {
    try {
      await apiRequest('/api/first-redeemer/test', { method: 'POST', body: JSON.stringify({}) });
      onNotify('Sent test 1st redeemer to OBS Overlay!', 'success');
      loadData();
    } catch (err) {
      onNotify(err.message, 'error');
    }
  };

  const handleReset = async () => {
    try {
      await apiRequest('/api/first-redeemer/reset', { method: 'POST' });
      onNotify('Cleared First Redeemer overlay.', 'info');
      loadData();
    } catch (err) {
      onNotify(err.message, 'error');
    }
  };

  const addWhitelistWord = (word) => {
    const clean = word.trim();
    if (!clean) return;
    const current = settings.whitelistWords || [];
    if (current.includes(clean)) return;
    setSettings({ ...settings, whitelistWords: [...current, clean] });
    setNewWord('');
  };

  const removeWhitelistWord = (word) => {
    setSettings({
      ...settings,
      whitelistWords: (settings.whitelistWords || []).filter((w) => w !== word),
    });
  };

  const applyThemePreset = (key) => {
    const p = FR_THEME_PRESETS[key];
    if (!p) return;
    setSettings({
      ...settings,
      cardTheme: key,
      cardBgColor: p.bg,
      cardBgOpacity: p.opacity,
      cardBorderColor: p.border,
      cardGlowColor: p.glow,
      cardRadius: p.radius,
    });
  };

  return (
    <div className="space-y-6">
      {/* Top Action & OBS URL Bar */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Crown className="h-5 w-5 text-amber-400" />
            <div>
              <h2 className="text-sm font-semibold text-white">First Redeemer Overlay</h2>
              <p className="text-xs text-zinc-400">
                Shows the 1st Channel Points redeemer per livestream and resets on stream start/stop.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={handleSubscribe}
              disabled={subscribing}
              className="inline-flex items-center gap-1.5 rounded-lg bg-twitch-purple hover:bg-twitch-purpleHover px-3 py-1.5 text-xs font-semibold text-white transition disabled:opacity-50"
            >
              <Zap className="h-3.5 w-3.5" />
              {subscribing
                ? 'Syncing...'
                : settings.eventsubActive
                ? 'EventSub Active'
                : 'Enable EventSub'}
            </button>
            <button
              onClick={handleTest}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-100 transition"
            >
              <FlaskConical className="h-3.5 w-3.5" />
              Test Overlay
            </button>
            <button
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-100 transition"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
          </div>
        </div>

        {overlayUrl && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950/70 px-3.5 py-2">
            <code className="text-xs text-zinc-300 truncate">{overlayUrl}</code>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => {
                  navigator.clipboard.writeText(overlayUrl);
                  onNotify('Copied First Redeemer OBS URL!', 'success');
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 px-2.5 py-1 text-xs text-zinc-200"
              >
                <Copy className="h-3 w-3" />
                Copy
              </button>
              <a
                href={overlayUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 px-2.5 py-1 text-xs text-zinc-200"
              >
                Preview
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>
        )}

        {/* Live Card Preview */}
        <div className="rounded-xl border border-zinc-800 bg-zinc-950/90 p-6 flex flex-col items-center justify-center min-h-[110px]">
          <FirstRedeemerCard
            settings={settings}
            redemption={
              session?.latestRedemption || {
                displayName: 'Viewer99',
                rewardTitle: settings.whitelistWords?.[0] || 'คนแรกเลยล่ะ',
              }
            }
            isPreview
          />
          <p className="text-[11px] text-zinc-500 mt-3">
            {session?.latestRedemption
              ? `Current 1st Redeemer: @${session.latestRedemption.displayName} (${session.latestRedemption.rewardTitle})`
              : 'Preview (no active redemption in current stream session)'}
          </p>
        </div>
      </div>

      {/* Settings Form */}
      <form onSubmit={handleSave} className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6 space-y-6">
        {/* Whitelist Words */}
        <div className="space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-white">Reward Whitelist (Trigger Words)</h3>
            <p className="text-xs text-zinc-400">
              Only these Channel Point reward titles trigger the 1st Redeemer overlay. (Leave empty
              to allow any non-song-request reward.)
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={newWord}
              onChange={(e) => setNewWord(e.target.value)}
              placeholder="Add reward title (e.g. คนแรกเลยล่ะ)"
              className="flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-sm text-white focus:border-twitch-purple focus:outline-none"
            />
            <button
              type="button"
              onClick={() => addWhitelistWord(newWord)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 px-4 py-2 text-xs font-medium text-white"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Word
            </button>
          </div>

          {rewards.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {rewards.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => addWhitelistWord(r.title)}
                  className="rounded-lg border border-zinc-800 bg-zinc-950 hover:border-twitch-purple px-2.5 py-1 text-[11px] text-zinc-300"
                >
                  + {r.title}
                </button>
              ))}
            </div>
          )}

          {(settings.whitelistWords || []).length > 0 && (
            <div className="flex flex-wrap gap-2">
              {settings.whitelistWords.map((w) => (
                <span
                  key={w}
                  className="inline-flex items-center gap-1.5 rounded-full bg-twitch-purple/20 border border-twitch-purple/40 px-3 py-1 text-xs text-white"
                >
                  {w}
                  <button type="button" onClick={() => removeWhitelistWord(w)} className="text-zinc-300 hover:text-white">
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Theme Presets */}
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-white">Theme Presets</label>
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
            {Object.keys(FR_THEME_PRESETS).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => applyThemePreset(key)}
                className={`rounded-xl border px-3 py-2 text-xs font-medium capitalize transition ${
                  settings.cardTheme === key
                    ? 'border-twitch-purple bg-twitch-purple/20 text-white'
                    : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700'
                }`}
              >
                {key}
              </button>
            ))}
          </div>
        </div>

        {/* Typography & Text */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">Font Family</label>
            <select
              value={settings.fontFamily || 'Kanit'}
              onChange={(e) => setSettings({ ...settings, fontFamily: e.target.value })}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
            >
              {FONTS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">Scale</label>
            <select
              value={String(settings.fontSizeScale || 1)}
              onChange={(e) => setSettings({ ...settings, fontSizeScale: Number(e.target.value) })}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
            >
              <option value="0.85">85% (Small)</option>
              <option value="1">100% (Default)</option>
              <option value="1.2">120% (Large)</option>
              <option value="1.4">140% (XL)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">Corner Radius</label>
            <select
              value={settings.cardRadius || '16px'}
              onChange={(e) => setSettings({ ...settings, cardRadius: e.target.value })}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
            >
              <option value="4px">4px (Sharp)</option>
              <option value="8px">8px (Sci-Fi)</option>
              <option value="16px">16px (Modern)</option>
              <option value="24px">24px (Pill)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">Reward Prefix</label>
            <input
              type="text"
              value={settings.rewardPrefix ?? '#'}
              onChange={(e) => setSettings({ ...settings, rewardPrefix: e.target.value })}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">Reward Text Mode</label>
            <select
              value={settings.rewardTextMode || 'twitch'}
              onChange={(e) => setSettings({ ...settings, rewardTextMode: e.target.value })}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
            >
              <option value="twitch">Twitch Reward Title</option>
              <option value="custom">Custom Text</option>
              <option value="both">Custom Text + Reward</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">Custom Badge / Text</label>
            <input
              type="text"
              value={settings.customRewardText || ''}
              onChange={(e) =>
                setSettings({ ...settings, customRewardText: e.target.value, badgeText: e.target.value })
              }
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
            />
          </div>
        </div>

        {/* Colors */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            ['cardBgColor', 'Card BG'],
            ['cardBorderColor', 'Border'],
            ['cardGlowColor', 'Glow'],
            ['viewerColor', 'Viewer'],
            ['atColor', '@ Prefix'],
            ['hashColor', '# Prefix'],
            ['rewardColor', 'Reward'],
            ['textBorderColor', 'Text Stroke'],
          ].map(([key, label]) => (
            <label
              key={key}
              className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-xs text-zinc-300"
            >
              <span>{label}</span>
              <input
                type="color"
                value={settings[key] || '#ffffff'}
                onChange={(e) => setSettings({ ...settings, [key]: e.target.value })}
                className="h-6 w-8 rounded bg-transparent cursor-pointer"
              />
            </label>
          ))}
        </div>

        {/* Toggles + Sound */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[
            ['enabled', 'Enable 1st Redeemer'],
            ['soundEnabled', 'Play Sound Chime'],
            ['borderEnabled', 'Show Card Border'],
            ['bloomEnabled', 'Show Ambient Glow'],
            ['shadowEnabled', 'Show Drop Shadow'],
            ['textBorderEnabled', 'Text Outline Stroke'],
          ].map(([key, label]) => (
            <label
              key={key}
              className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950/60 px-3.5 py-2.5 text-xs text-zinc-200 cursor-pointer"
            >
              <span>{label}</span>
              <input
                type="checkbox"
                checked={Boolean(settings[key])}
                onChange={() => setSettings({ ...settings, [key]: !settings[key] })}
                className="h-4 w-4 accent-twitch-purple"
              />
            </label>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">
              Card Opacity ({Math.round((settings.cardBgOpacity ?? 0.94) * 100)}%)
            </label>
            <input
              type="range"
              min="0"
              max="1"
              step="0.02"
              value={settings.cardBgOpacity ?? 0.94}
              onChange={(e) => setSettings({ ...settings, cardBgOpacity: Number(e.target.value) })}
              className="w-full accent-twitch-purple"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1 flex items-center gap-1.5">
              <Volume2 className="h-3.5 w-3.5" />
              Sound Volume ({Math.round((settings.soundVolume ?? 0.7) * 100)}%)
            </label>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={settings.soundVolume ?? 0.7}
              onChange={(e) => setSettings({ ...settings, soundVolume: Number(e.target.value) })}
              className="w-full accent-twitch-purple"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-twitch-purple hover:bg-twitch-purpleHover px-5 py-2.5 text-sm font-semibold text-white transition disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Saving...' : 'Save First Redeemer Settings'}
          </button>
        </div>
      </form>
    </div>
  );
}

