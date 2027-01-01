import React, { useEffect, useRef, useState } from 'react';
import {
  Copy,
  Crown,
  ExternalLink,
  FlaskConical,
  Plus,
  RotateCcw,
  Upload,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import { apiRequest } from '../utils/api.js';
import {
  ensureGoogleFontLoaded,
  FirstRedeemerCard,
  FR_THEME_PRESETS,
  playFirstRedeemerChime,
} from '../pages/FirstRedeemerOverlay.jsx';

const SUB_TABS = [
  { id: 'text', label: 'ข้อความ & สัญลักษณ์' },
  { id: 'colors', label: 'สี & เส้นขอบ' },
  { id: 'card', label: 'การ์ด & แสงเรือง' },
  { id: 'general', label: 'ฟอนต์, ขนาด & เสียง' },
  { id: 'whitelist', label: 'Whitelist แต้ม' },
];

const INITIAL_FONT_CATALOG = [
  // Google Fonts - Thai
  { name: 'Kanit', source: 'google' },
  { name: 'Prompt', source: 'google' },
  { name: 'Mitr', source: 'google' },
  { name: 'Chakra Petch', source: 'google' },
  { name: 'Sarabun', source: 'google' },
  { name: 'Noto Sans Thai', source: 'google' },
  { name: 'IBM Plex Sans Thai', source: 'google' },
  { name: 'Anuphan', source: 'google' },
  { name: 'Bai Jamjuree', source: 'google' },
  { name: 'K2D', source: 'google' },
  { name: 'Kodchasan', source: 'google' },
  { name: 'Mali', source: 'google' },
  { name: 'Sriracha', source: 'google' },
  { name: 'Itim', source: 'google' },
  { name: 'Pattaya', source: 'google' },
  { name: 'Chonburi', source: 'google' },
  // Google Fonts - Gaming / Display
  { name: 'Outfit', source: 'google' },
  { name: 'Poppins', source: 'google' },
  { name: 'Montserrat', source: 'google' },
  { name: 'Inter', source: 'google' },
  { name: 'Roboto', source: 'google' },
  { name: 'Bebas Neue', source: 'google' },
  { name: 'Orbitron', source: 'google' },
  { name: 'Rajdhani', source: 'google' },
  { name: 'Audiowide', source: 'google' },
  { name: 'Press Start 2P', source: 'google' },
  { name: 'Silkscreen', source: 'google' },
  { name: 'JetBrains Mono', source: 'google' },
  // Microsoft / Windows
  { name: 'Segoe UI', source: 'microsoft' },
  { name: 'Tahoma', source: 'microsoft' },
  { name: 'Leelawadee UI', source: 'microsoft' },
  { name: 'Cordia New', source: 'microsoft' },
  { name: 'Consolas', source: 'microsoft' },
  { name: 'Cascadia Code', source: 'microsoft' },
  { name: 'Calibri', source: 'microsoft' },
  { name: 'Arial', source: 'microsoft' },
  { name: 'Impact', source: 'microsoft' },
];

export default function FirstRedeemerTab({ channel, onNotify }) {
  const [settings, setSettings] = useState(null);
  const [session, setSession] = useState(null);
  const [stats, setStats] = useState({ leaderboard: [], recentLogs: [] });
  const [rewards, setRewards] = useState([]);
  const [activeSubTab, setActiveSubTab] = useState('text');
  const [backdrop, setBackdrop] = useState('dark');
  const [newWord, setNewWord] = useState('');
  const [saveState, setSaveState] = useState('idle'); // 'idle' | 'saving' | 'saved' | 'error'
  const [subscribing, setSubscribing] = useState(false);

  // Font picker state
  const [fontCatalog, setFontCatalog] = useState(INITIAL_FONT_CATALOG);
  const [fontSearch, setFontSearch] = useState('');
  const [fontSource, setFontSource] = useState('all');
  const [loadingLocalFonts, setLoadingLocalFonts] = useState(false);

  const saveTimerRef = useRef(null);
  const soundFileRef = useRef(null);

  const loadData = async () => {
    try {
      const [frRes, rwRes, statsRes] = await Promise.all([
        apiRequest('/api/first-redeemer'),
        apiRequest('/api/twitch/rewards').catch(() => ({ rewards: [] })),
        apiRequest('/api/first-redeemer/stats').catch(() => ({ leaderboard: [], recentLogs: [] })),
      ]);
      setSettings(frRes.settings);
      setSession(frRes.session);
      setRewards(rwRes.rewards || []);
      setStats(statsRes);
      if (frRes.settings?.fontFamily) {
        ensureGoogleFontLoaded(frRes.settings.fontFamily);
      }
    } catch (err) {
      onNotify(err.message, 'error');
    }
  };

  useEffect(() => {
    loadData();
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  if (!settings) {
    return (
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-8 text-center text-xs text-zinc-400">
        Loading First Redeemer settings...
      </div>
    );
  }

  const updateAndAutoSave = (patch, delay = 250) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      setSaveState('saving');
      saveTimerRef.current = setTimeout(async () => {
        try {
          await apiRequest('/api/first-redeemer/settings', {
            method: 'PUT',
            body: JSON.stringify(next),
          });
          setSaveState('saved');
        } catch (err) {
          setSaveState('error');
          onNotify(err.message, 'error');
        }
      }, delay);
      return next;
    });
  };

  const overlayToken = settings.legacyOverlayToken || channel?.overlayToken || '';
  const overlayUrl = overlayToken
    ? `${window.location.origin}/first-redeemer/${overlayToken}`
    : '';

  const handleSubscribe = async () => {
    setSubscribing(true);
    try {
      const res = await apiRequest('/api/first-redeemer/subscribe', { method: 'POST' });
      onNotify(
        res.ok
          ? 'Subscribed to stream.online, stream.offline & redemptions!'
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
      onNotify('ส่งทดสอบแต้มไปยัง OBS Overlay แล้ว!', 'success');
      loadData();
    } catch (err) {
      onNotify(err.message, 'error');
    }
  };

  const handleReset = async () => {
    try {
      await apiRequest('/api/first-redeemer/reset', { method: 'POST' });
      onNotify('ล้างหน้าจอ First Redeemer แล้ว', 'info');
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
    updateAndAutoSave({ whitelistWords: [...current, clean] }, 0);
    setNewWord('');
  };

  const toggleWhitelistWord = (word) => {
    const current = settings.whitelistWords || [];
    if (current.includes(word)) {
      updateAndAutoSave({ whitelistWords: current.filter((w) => w !== word) }, 0);
    } else {
      updateAndAutoSave({ whitelistWords: [...current, word] }, 0);
    }
  };

  const handleLoadLocalFonts = async () => {
    if (typeof window.queryLocalFonts !== 'function') {
      onNotify('เบราว์เซอร์นี้ไม่รองรับการดึงฟอนต์จากเครื่อง (แนะนำ Chrome / Edge)', 'error');
      return;
    }
    setLoadingLocalFonts(true);
    try {
      const local = await window.queryLocalFonts();
      const existing = new Set(fontCatalog.map((f) => f.name.toLowerCase()));
      const additions = [];
      for (const f of local) {
        const fam = (f.family || '').trim();
        if (fam && !existing.has(fam.toLowerCase())) {
          existing.add(fam.toLowerCase());
          additions.push({ name: fam, source: 'local' });
        }
      }
      setFontCatalog((prev) => [...prev, ...additions]);
      onNotify(`ดึงฟอนต์จากเครื่องเพิ่ม ${additions.length} ฟอนต์สำเร็จ!`, 'success');
    } catch (err) {
      onNotify(`อ่านฟอนต์ไม่สำเร็จ: ${err.message}`, 'error');
    } finally {
      setLoadingLocalFonts(false);
    }
  };

  const handleSoundFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('audio/')) {
      onNotify('กรุณาเลือกไฟล์เสียง (.mp3, .wav, .ogg)', 'error');
      return;
    }
    if (file.size > 500 * 1024) {
      onNotify('ไฟล์เสียงต้องมีขนาดไม่เกิน 500KB', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const updated = { ...settings, customSoundData: reader.result };
        updateAndAutoSave({ customSoundData: reader.result }, 0);
        playFirstRedeemerChime(updated);
      }
    };
    reader.readAsDataURL(file);
  };

  const filteredFonts = fontCatalog.filter((f) => {
    if (fontSource !== 'all' && f.source !== fontSource) return false;
    if (!fontSearch.trim()) return true;
    return f.name.toLowerCase().includes(fontSearch.trim().toLowerCase());
  });

  const stageBgClass =
    backdrop === 'bright'
      ? 'bg-slate-200'
      : backdrop === 'grid'
      ? 'bg-[conic-gradient(#1e293b_90deg,#0f172a_90deg_180deg,#1e293b_180deg_270deg,#0f172a_270deg)] bg-[length:16px_16px]'
      : 'bg-gradient-to-br from-[#1b1230] to-[#080511]';

  return (
    <div className="space-y-5">
      {/* Compact OBS URL & EventSub Header */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Crown className="h-5 w-5 text-amber-400" />
            <div>
              <h2 className="text-sm font-semibold text-white">First Redeemer Overlay</h2>
              <p className="text-xs text-zinc-400">
                แสดงผู้ชมคนแรกที่แลกแต้มในสตรีม (รีเซ็ตอัตโนมัติเมื่อเริ่ม/จบไลฟ์)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSubscribe}
            disabled={subscribing}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              settings.eventsubActive
                ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300'
                : 'bg-twitch-purple hover:bg-twitch-purpleHover text-white'
            }`}
          >
            <Zap className="h-3.5 w-3.5" />
            {subscribing
              ? 'Syncing...'
              : settings.eventsubActive
              ? 'EventSub Active'
              : 'Enable EventSub'}
          </button>
        </div>

        {overlayUrl && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950/70 px-3 py-2">
            <code className="text-xs text-zinc-300 truncate">{overlayUrl}</code>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(overlayUrl);
                  onNotify('คัดลอกลิงก์ First Redeemer OBS แล้ว!', 'success');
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
      </div>

      {/* 2-Column Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: 5 Sub-Tabs */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap gap-1.5 p-1.5 rounded-2xl border border-zinc-800 bg-zinc-900/70">
            {SUB_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveSubTab(t.id)}
                className={`flex-auto min-w-fit rounded-xl px-3.5 py-2 text-xs font-semibold transition whitespace-nowrap text-center ${
                  activeSubTab === t.id
                    ? 'bg-twitch-purple/25 border border-twitch-purple/50 text-white shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50 border border-transparent'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5 space-y-4">
            {/* TAB 1: Text & Prefix */}
            {activeSubTab === 'text' && (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                    สัญลักษณ์นำหน้า (Prefix Symbol)
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      maxLength={10}
                      value={settings.rewardPrefix ?? '#'}
                      onChange={(e) => updateAndAutoSave({ rewardPrefix: e.target.value })}
                      className="w-20 text-center font-bold rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                    />
                    {['#', '👑', '✨', '🏆', ''].map((p) => (
                      <button
                        key={p || 'empty'}
                        type="button"
                        onClick={() => updateAndAutoSave({ rewardPrefix: p }, 0)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                          settings.rewardPrefix === p
                            ? 'border-twitch-purple bg-twitch-purple/25 text-white'
                            : 'border-zinc-700 bg-zinc-950 text-zinc-300 hover:border-zinc-500'
                        }`}
                      >
                        {p || 'ว่าง'}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                    รูปแบบข้อความแสดงผล (Display Text Mode)
                  </label>
                  <select
                    value={settings.rewardTextMode || 'twitch'}
                    onChange={(e) => updateAndAutoSave({ rewardTextMode: e.target.value }, 0)}
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-sm text-white"
                  >
                    <option value="twitch">แสดงชื่อแต้มจาก Twitch</option>
                    <option value="custom">แสดงข้อความกำหนดเอง</option>
                    <option value="both">แสดงข้อความกำหนดเอง + ชื่อแต้ม</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                    ข้อความกำหนดเอง (Custom Text / Badge)
                  </label>
                  <input
                    type="text"
                    value={settings.customRewardText || ''}
                    onChange={(e) =>
                      updateAndAutoSave({
                        customRewardText: e.target.value,
                        badgeText: e.target.value,
                      })
                    }
                    placeholder="เช่น 👑 1ST REDEEMER หรือใส่ {reward}"
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-sm text-white"
                  />
                </div>
              </div>
            )}

            {/* TAB 2: Text Colors & Stroke */}
            {activeSubTab === 'colors' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[
                    ['atColor', 'สีเครื่องหมาย @', ['#fbbf24', '#c084fc', '#38bdf8', '#fb7185', '#34d399', '#ffffff']],
                    ['viewerColor', 'สีชื่อผู้ชม', ['#ffffff', '#fef08a', '#e9d5ff', '#a5f3fc', '#fbcfe8', '#86efac']],
                    ['hashColor', 'สีเครื่องหมาย #', ['#c4b5fd', '#38bdf8', '#fb7185', '#34d399', '#fbbf24', '#ffffff']],
                    ['rewardColor', 'สีชื่อแต้มรางวัล', ['#ffffff', '#fef08a', '#e9d5ff', '#a5f3fc', '#fbcfe8', '#86efac']],
                  ].map(([key, label, chips]) => (
                    <div key={key} className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3 space-y-2">
                      <span className="block text-xs font-medium text-zinc-300">{label}</span>
                      <div className="flex items-center gap-2 flex-wrap">
                        <input
                          type="color"
                          value={settings[key] || '#ffffff'}
                          onChange={(e) => updateAndAutoSave({ [key]: e.target.value })}
                          className="h-7 w-9 rounded bg-transparent cursor-pointer"
                        />
                        {chips.map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => updateAndAutoSave({ [key]: c }, 0)}
                            style={{ backgroundColor: c }}
                            className="h-5 w-5 rounded-full border border-white/30 hover:scale-110 transition"
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="rounded-xl border border-twitch-purple/30 bg-twitch-purple/10 p-4 space-y-3">
                  <label className="flex items-center justify-between text-xs font-semibold text-white cursor-pointer">
                    <span>เส้นขอบตัวอักษร (Text Stroke)</span>
                    <input
                      type="checkbox"
                      checked={Boolean(settings.textBorderEnabled)}
                      onChange={() =>
                        updateAndAutoSave({ textBorderEnabled: !settings.textBorderEnabled }, 0)
                      }
                      className="h-4 w-4 accent-twitch-purple"
                    />
                  </label>
                  <div className="flex items-center gap-3 flex-wrap">
                    <input
                      type="color"
                      value={settings.textBorderColor || '#000000'}
                      onChange={(e) =>
                        updateAndAutoSave({ textBorderEnabled: true, textBorderColor: e.target.value })
                      }
                      className="h-7 w-9 rounded bg-transparent cursor-pointer"
                    />
                    {['1px', '2px', '3px', '4px'].map((w) => (
                      <button
                        key={w}
                        type="button"
                        onClick={() =>
                          updateAndAutoSave({ textBorderEnabled: true, textBorderWidth: w }, 0)
                        }
                        className={`rounded-full px-3 py-1 text-xs border transition ${
                          settings.textBorderWidth === w
                            ? 'border-twitch-purple bg-twitch-purple/30 text-white'
                            : 'border-zinc-700 bg-zinc-950 text-zinc-400'
                        }`}
                      >
                        {w}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: Card Appearance */}
            {activeSubTab === 'card' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                  {Object.keys(FR_THEME_PRESETS).map((key) => {
                    const p = FR_THEME_PRESETS[key];
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() =>
                          updateAndAutoSave(
                            {
                              cardTheme: key,
                              cardBgColor: p.bg,
                              cardBgOpacity: p.opacity,
                              cardBorderColor: p.border,
                              cardGlowColor: p.glow,
                              cardRadius: p.radius,
                            },
                            0
                          )
                        }
                        className={`rounded-xl border px-2.5 py-2 text-xs font-medium capitalize transition ${
                          settings.cardTheme === key
                            ? 'border-twitch-purple bg-twitch-purple/20 text-white'
                            : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700'
                        }`}
                      >
                        {key}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3 space-y-2">
                    <span className="text-xs text-zinc-300">สีพื้นหลังการ์ด</span>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={settings.cardBgColor || '#1c1030'}
                        onChange={(e) => updateAndAutoSave({ cardBgColor: e.target.value })}
                        className="h-7 w-9 rounded bg-transparent cursor-pointer"
                      />
                      <div className="flex-1">
                        <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                          <span>ความโปร่งใส</span>
                          <span>{Math.round((settings.cardBgOpacity ?? 0.94) * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min="0"
                          max="1"
                          step="0.02"
                          value={settings.cardBgOpacity ?? 0.94}
                          onChange={(e) =>
                            updateAndAutoSave({ cardBgOpacity: Number(e.target.value) })
                          }
                          className="w-full accent-twitch-purple"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3 space-y-2">
                    <span className="text-xs text-zinc-300">ความโค้งมน (Corner Radius)</span>
                    <select
                      value={settings.cardRadius || '16px'}
                      onChange={(e) => updateAndAutoSave({ cardRadius: e.target.value }, 0)}
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs text-white"
                    >
                      <option value="4px">4px (เหลี่ยมคม)</option>
                      <option value="8px">8px (Sci-Fi)</option>
                      <option value="16px">16px (มาตรฐาน)</option>
                      <option value="24px">24px (โค้งมนมาก)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {[
                    ['borderEnabled', 'cardBorderColor', 'เส้นขอบการ์ด'],
                    ['bloomEnabled', 'cardGlowColor', 'เรืองแสง Bloom'],
                    ['shadowEnabled', 'cardShadowColor', 'เงาการ์ด'],
                  ].map(([toggleKey, colorKey, label]) => (
                    <div
                      key={toggleKey}
                      className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3 space-y-2"
                    >
                      <label className="flex items-center justify-between text-xs text-zinc-200 cursor-pointer">
                        <span>{label}</span>
                        <input
                          type="checkbox"
                          checked={Boolean(settings[toggleKey])}
                          onChange={() =>
                            updateAndAutoSave({ [toggleKey]: !settings[toggleKey] }, 0)
                          }
                          className="h-4 w-4 accent-twitch-purple"
                        />
                      </label>
                      <input
                        type="color"
                        value={settings[colorKey] || '#c4b5fd'}
                        onChange={(e) =>
                          updateAndAutoSave({ [toggleKey]: true, [colorKey]: e.target.value })
                        }
                        className="h-7 w-full rounded bg-transparent cursor-pointer"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB 4: Font, Scale & Sound */}
            {activeSubTab === 'general' && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-zinc-300">
                      ฟอนต์ตัวอักษร (เลือกแล้ว: <span className="text-twitch-purple font-bold">{settings.fontFamily}</span>)
                    </label>
                    <button
                      type="button"
                      onClick={handleLoadLocalFonts}
                      disabled={loadingLocalFonts}
                      className="rounded-lg border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 px-2.5 py-1 text-[11px] text-zinc-200"
                    >
                      {loadingLocalFonts ? 'กำลังโหลด...' : '🖥️ ดึงฟอนต์จากเครื่อง'}
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <input
                      type="search"
                      value={fontSearch}
                      onChange={(e) => setFontSearch(e.target.value)}
                      placeholder="🔍 ค้นหาฟอนต์ Google, Microsoft หรือพิมพ์ชื่อฟอนต์..."
                      className="flex-1 min-w-[180px] rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-white"
                    />
                    {['all', 'google', 'microsoft', 'local'].map((src) => (
                      <button
                        key={src}
                        type="button"
                        onClick={() => setFontSource(src)}
                        className={`rounded-lg px-2.5 py-1 text-[11px] border capitalize ${
                          fontSource === src
                            ? 'border-twitch-purple bg-twitch-purple/25 text-white'
                            : 'border-zinc-800 bg-zinc-950 text-zinc-400'
                        }`}
                      >
                        {src === 'all' ? 'ทั้งหมด' : src}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-48 overflow-y-auto p-2 rounded-xl border border-zinc-800 bg-zinc-950/60">
                    {filteredFonts.map((f) => {
                      if (f.source === 'google' && fontSearch.trim()) {
                        ensureGoogleFontLoaded(f.name);
                      }
                      const active = settings.fontFamily === f.name;
                      return (
                        <button
                          key={`${f.source}-${f.name}`}
                          type="button"
                          onClick={() => {
                            ensureGoogleFontLoaded(f.name);
                            updateAndAutoSave({ fontFamily: f.name }, 0);
                          }}
                          style={{ fontFamily: f.name }}
                          className={`flex items-center justify-between gap-1 rounded-lg border px-2.5 py-1.5 text-xs text-left truncate transition ${
                            active
                              ? 'border-twitch-purple bg-twitch-purple/25 text-white'
                              : 'border-zinc-800 bg-zinc-900/70 text-zinc-300 hover:border-zinc-600'
                          }`}
                        >
                          <span className="truncate">{f.name}</span>
                          <span className="text-[9px] uppercase opacity-60 shrink-0">{f.source}</span>
                        </button>
                      );
                    })}
                    {fontSearch.trim() &&
                      !fontCatalog.some((f) => f.name.toLowerCase() === fontSearch.trim().toLowerCase()) && (
                        <button
                          type="button"
                          onClick={() => {
                            const customName = fontSearch.trim();
                            ensureGoogleFontLoaded(customName);
                            setFontCatalog((prev) => [{ name: customName, source: 'google' }, ...prev]);
                            updateAndAutoSave({ fontFamily: customName }, 0);
                          }}
                          className="col-span-full rounded-lg border border-dashed border-twitch-purple/50 py-1.5 text-xs text-twitch-purple hover:bg-twitch-purple/10"
                        >
                          + ดึงฟอนต์ &quot;{fontSearch.trim()}&quot; จาก Google Fonts
                        </button>
                      )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">
                    ขนาด Overlay (Size Scale)
                  </label>
                  <select
                    value={String(settings.fontSizeScale || 1)}
                    onChange={(e) =>
                      updateAndAutoSave({ fontSizeScale: Number(e.target.value) }, 0)
                    }
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                  >
                    <option value="0.85">85% (กะทัดรัด)</option>
                    <option value="1">100% (มาตรฐาน)</option>
                    <option value="1.2">120% (ใหญ่)</option>
                    <option value="1.4">140% (ใหญ่พิเศษ)</option>
                  </select>
                </div>

                {/* Sound Alert + Upload */}
                <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-4 space-y-3">
                  <label className="flex items-center justify-between text-xs font-semibold text-white cursor-pointer">
                    <span>เปิดเสียงแจ้งเตือน (Sound Alert)</span>
                    <input
                      type="checkbox"
                      checked={Boolean(settings.soundEnabled)}
                      onChange={() =>
                        updateAndAutoSave({ soundEnabled: !settings.soundEnabled }, 0)
                      }
                      className="h-4 w-4 accent-twitch-purple"
                    />
                  </label>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={soundFileRef}
                      type="file"
                      accept="audio/*"
                      onChange={handleSoundFileChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => soundFileRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 px-3 py-1.5 text-xs text-zinc-200"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      เลือกไฟล์เสียง (.mp3/.wav)
                    </button>
                    <button
                      type="button"
                      onClick={() => playFirstRedeemerChime(settings)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 px-3 py-1.5 text-xs text-zinc-200"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                      ทดสอบเสียง
                    </button>
                    {settings.customSoundData && (
                      <button
                        type="button"
                        onClick={() => updateAndAutoSave({ customSoundData: '' }, 0)}
                        className="rounded-lg border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-400 hover:text-white"
                      >
                        ใช้เสียงเริ่มต้น
                      </button>
                    )}
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                      <span>ความดังเสียง</span>
                      <span>{Math.round((settings.soundVolume ?? 0.7) * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      value={settings.soundVolume ?? 0.7}
                      onChange={(e) =>
                        updateAndAutoSave({ soundVolume: Number(e.target.value) })
                      }
                      className="w-full accent-twitch-purple"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* TAB 5: Whitelist */}
            {activeSubTab === 'whitelist' && (
              <div className="space-y-4">
                <p className="text-xs text-zinc-400">
                  ระบุชื่อแต้มที่อนุญาตให้แสดงบน Overlay (หากปล่อยว่างไว้ จะแสดงทุกแต้มที่ไม่ใช่คำสั่งขอเพลง)
                </p>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newWord}
                    onChange={(e) => setNewWord(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addWhitelistWord(newWord);
                      }
                    }}
                    placeholder="พิมพ์ชื่อแต้ม เช่น คนแรกเลยล่ะ แล้วกด Enter"
                    className="flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-sm text-white"
                  />
                  <button
                    type="button"
                    onClick={() => addWhitelistWord(newWord)}
                    className="inline-flex items-center gap-1 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 px-4 py-2 text-xs font-medium text-white"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    เพิ่มแต้ม
                  </button>
                </div>

                {(settings.whitelistWords || []).length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {settings.whitelistWords.map((w) => (
                      <span
                        key={w}
                        className="inline-flex items-center gap-1.5 rounded-full bg-twitch-purple/20 border border-twitch-purple/40 px-3 py-1 text-xs text-white"
                      >
                        {w}
                        <button
                          type="button"
                          onClick={() => toggleWhitelistWord(w)}
                          className="text-zinc-300 hover:text-white"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                {rewards.length > 0 && (
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3 space-y-2">
                    <span className="text-xs font-medium text-zinc-400">
                      แต้มในช่อง Twitch ของคุณ (คลิกเพื่อเพิ่ม/ลบ):
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {rewards.map((r) => {
                        const selected = (settings.whitelistWords || []).includes(r.title);
                        return (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => toggleWhitelistWord(r.title)}
                            className={`rounded-full border px-3 py-1 text-xs transition ${
                              selected
                                ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-200'
                                : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-twitch-purple'
                            }`}
                          >
                            {selected ? '✓ ' : '+ '}
                            {r.title} ({r.cost})
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right: Sticky Live Preview */}
        <aside className="lg:col-span-5 lg:sticky lg:top-20 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-white flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" />
              Live Preview
            </span>
            <div className="flex gap-1 bg-zinc-950 p-1 rounded-full border border-zinc-800 text-[11px]">
              {[
                ['dark', 'มืด'],
                ['bright', 'สว่าง'],
                ['grid', 'โปร่ง'],
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setBackdrop(id)}
                  className={`px-2.5 py-0.5 rounded-full transition ${
                    backdrop === id ? 'bg-zinc-700 text-white' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div
            className={`min-h-[150px] rounded-xl border border-dashed border-zinc-700/60 p-4 flex items-center justify-center overflow-hidden ${stageBgClass}`}
          >
            <FirstRedeemerCard
              settings={settings}
              redemption={
                session?.latestRedemption || {
                  displayName: 'ViewerName',
                  rewardTitle: settings.whitelistWords?.[0] || 'คนแรกเลยล่ะ',
                }
              }
              isPreview
            />
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleTest}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 px-3 py-2 text-xs font-medium text-white transition"
            >
              <FlaskConical className="h-3.5 w-3.5" />
              ส่งทดสอบแต้ม
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 px-3 py-2 text-xs font-medium text-rose-300 transition"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              ล้างหน้าจอ
            </button>
          </div>

          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-center text-[11px] text-emerald-300">
            {saveState === 'saving'
              ? 'กำลังบันทึกอัตโนมัติ...'
              : saveState === 'error'
              ? 'บันทึกไม่สำเร็จ กรุณาลองใหม่'
              : 'บันทึกอัตโนมัติทุกครั้งที่ปรับแต่ง ✓'}
          </div>
        </aside>
      </div>

      {/* First Redeemer Leaderboard & Logs */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-white">สถิติผู้แลกแต้มคนแรก (First Redeemer Log)</h3>
          <p className="text-xs text-zinc-400">
            นับเฉพาะการแลกแต้มจริงในแต่ละไลฟ์ (ไม่นับการกดส่งทดสอบแต้ม)
          </p>
        </div>

        {stats.leaderboard.length === 0 ? (
          <p className="text-xs text-zinc-500 py-4 text-center">
            ยังไม่มีบันทึกผู้แลกแต้มคนแรก
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 overflow-hidden">
              <div className="px-4 py-2.5 border-b border-zinc-800 text-xs font-semibold text-zinc-300">
                อันดับคนแรกบ่อยที่สุด
              </div>
              <div className="divide-y divide-zinc-800/70 max-h-60 overflow-y-auto">
                {stats.leaderboard.map((row, idx) => (
                  <div key={row.user_login} className="flex items-center justify-between px-4 py-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-zinc-500 font-mono w-4">{idx + 1}.</span>
                      <span className="text-white font-medium truncate">@{row.display_name}</span>
                    </div>
                    <span className="rounded-full bg-twitch-purple/20 text-twitch-purple px-2 py-0.5 text-[11px] font-bold shrink-0">
                      {row.redeem_count} ครั้ง
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 overflow-hidden">
              <div className="px-4 py-2.5 border-b border-zinc-800 text-xs font-semibold text-zinc-300">
                ประวัติล่าสุด
              </div>
              <div className="divide-y divide-zinc-800/70 max-h-60 overflow-y-auto">
                {stats.recentLogs.map((log) => (
                  <div key={log.id} className="flex items-center justify-between gap-2 px-4 py-2 text-xs">
                    <div className="min-w-0">
                      <span className="text-white font-medium">@{log.display_name}</span>
                      <span className="text-zinc-500 ml-1.5 truncate">({log.reward_title})</span>
                    </div>
                    <span className="text-[11px] text-zinc-500 shrink-0">
                      {new Date(log.redeemed_at).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
