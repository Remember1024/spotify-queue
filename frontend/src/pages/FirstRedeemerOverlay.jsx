import React, { useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { apiRequest } from '../utils/api.js';
import './first-redeemer-overlay.css';

export const FR_THEME_PRESETS = {
  purple: { bg: '#1c1030', opacity: 0.94, border: '#c4b5fd', glow: '#a855f7', radius: '16px' },
  midnight: { bg: '#0f172a', opacity: 0.95, border: '#38bdf8', glow: '#38bdf8', radius: '16px' },
  cyberpunk: { bg: '#18181b', opacity: 0.95, border: '#f43f5e', glow: '#f43f5e', radius: '8px' },
  emerald: { bg: '#022c22', opacity: 0.94, border: '#34d399', glow: '#10b981', radius: '16px' },
  sunset: { bg: '#271406', opacity: 0.94, border: '#fbbf24', glow: '#f59e0b', radius: '16px' },
  stealth: { bg: '#09090b', opacity: 0.98, border: '#475569', glow: '#64748b', radius: '12px' },
};

function hexToRgba(hex, alpha = 1) {
  if (!hex) return `rgba(28, 16, 48, ${alpha})`;
  if (hex.startsWith('rgba') || hex.startsWith('rgb')) return hex;
  let c = hex.replace('#', '');
  if (c.length === 3) c = c.split('').map((x) => x + x).join('');
  const num = Number.parseInt(c, 16);
  if (Number.isNaN(num)) return `rgba(28, 16, 48, ${alpha})`;
  return `rgba(${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}, ${alpha})`;
}

const MICROSOFT_FONTS = new Set([
  'Segoe UI', 'Segoe UI Variable', 'Segoe Print', 'Segoe Script', 'Tahoma', 'Leelawadee UI',
  'Cordia New', 'Angsana New', 'Browallia New', 'DilleniaUPC', 'EucrosiaUPC', 'FreesiaUPC',
  'IrisUPC', 'JasmineUPC', 'KodchiangUPC', 'LilyUPC', 'Consolas', 'Cascadia Code',
  'Courier New', 'Lucida Console', 'Calibri', 'Cambria', 'Candara', 'Corbel', 'Verdana',
  'Trebuchet MS', 'Arial', 'Impact', 'Georgia', 'Times New Roman', 'Palatino Linotype',
  'Century Gothic', 'Franklin Gothic Medium', 'Comic Sans MS',
]);
const loadedFonts = new Set();

export function ensureGoogleFontLoaded(fontName) {
  const clean = (fontName || '').trim();
  if (!clean || MICROSOFT_FONTS.has(clean) || loadedFonts.has(clean)) return;
  loadedFonts.add(clean);
  const familyParam = encodeURIComponent(clean).replace(/%20/g, '+');
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${familyParam}:wght@300;400;500;600;700;800&display=swap`;
  document.head.appendChild(link);
}

export function playFirstRedeemerChime(settings) {
  const vol = Math.min(1, Math.max(0, Number(settings?.soundVolume ?? 0.7)));
  if (settings?.customSoundData) {
    try {
      const audio = new Audio(settings.customSoundData);
      audio.volume = vol;
      audio.play().catch(() => {});
      return;
    } catch {}
  }
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.15);
    gain.gain.setValueAtTime(Math.max(0.001, 0.16 * vol), ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
  } catch {}
}

export function FirstRedeemerCard({ settings, redemption, isPreview = false }) {
  const s = settings || {};
  ensureGoogleFontLoaded(s.fontFamily);
  const theme = FR_THEME_PRESETS[s.cardTheme || 'purple'] || FR_THEME_PRESETS.purple;
  const bgColor = s.cardBgColor || theme.bg;
  const bgOpacity = s.cardBgOpacity !== undefined ? Number(s.cardBgOpacity) : theme.opacity;
  const borderColor = s.cardBorderColor || theme.border;
  const glowColor = s.cardGlowColor || theme.glow;
  const shadowColor = s.cardShadowColor || '#000000';
  const radius = s.cardRadius || theme.radius;

  const isBorderEnabled = s.borderEnabled !== false && borderColor !== 'transparent';
  const isBloomEnabled = s.bloomEnabled !== false && glowColor !== 'transparent';
  const isShadowEnabled = s.shadowEnabled !== false && shadowColor !== 'transparent';
  const isTextBorder = Boolean(s.textBorderEnabled) && s.textBorderColor !== 'transparent';
  const borderText = (s.cardBorderText || '').trim();
  const hasBorderText = Boolean(borderText);

  const atColor = s.atColor || s.badgeColor || '#fbbf24';
  const hashColor = s.hashColor || borderColor || '#c4b5fd';

  const mode = s.rewardTextMode || 'twitch';
  const rawReward = redemption?.rewardTitle || 'Reward Title';
  const customTxt = s.customRewardText || s.badgeText || '👑 1ST REDEEMER';
  const rewardText =
    mode === 'custom'
      ? customTxt.replace('{reward}', rawReward)
      : mode === 'both'
      ? `${customTxt} • ${rawReward}`
      : rawReward;

  const prefix = s.rewardPrefix !== undefined && s.rewardPrefix !== null ? s.rewardPrefix : '#';

  const fontCss = /\s/.test(s.fontFamily || 'Kanit')
    ? `"${(s.fontFamily || 'Kanit').replace(/"/g, '')}"`
    : s.fontFamily || 'Kanit';

  const styleVars = {
    fontFamily: `${fontCss}, sans-serif`,
    '--fr-font': fontCss,
    '--fr-scale': isPreview ? Math.min(1, Number(s.fontSizeScale || 1)) : Number(s.fontSizeScale || 1),
    '--fr-at-color': atColor,
    '--fr-at-glow': isBloomEnabled ? `${atColor}66` : 'transparent',
    '--fr-viewer-color': s.viewerColor || '#ffffff',
    '--fr-hash-color': hashColor,
    '--fr-hash-glow': isBloomEnabled ? `${hashColor}66` : 'transparent',
    '--fr-reward-color': s.rewardColor || '#ffffff',
    '--fr-text-border-color': s.textBorderColor || '#000000',
    '--fr-text-border-width': s.textBorderWidth || '2px',
    '--fr-card-radius': radius,
    '--fr-card-bg':
      bgOpacity === 0
        ? 'transparent'
        : `linear-gradient(135deg, ${hexToRgba(bgColor, bgOpacity)} 0%, ${hexToRgba(
            bgColor,
            Math.min(1, bgOpacity + 0.04)
          )} 100%)`,
    '--fr-card-border': isBorderEnabled ? hexToRgba(borderColor, 0.35) : 'transparent',
    '--fr-card-shadow': isShadowEnabled ? `0 10px 30px -5px ${hexToRgba(shadowColor, 0.6)}` : 'none',
    '--fr-card-inset': isShadowEnabled ? 'inset 0 1px 0 rgba(255, 255, 255, 0.15)' : 'none',
    '--fr-card-glow': isBloomEnabled ? hexToRgba(glowColor, 0.28) : 'transparent',
    '--fr-card-glow-shadow': isBloomEnabled ? `0 0 25px -2px ${hexToRgba(glowColor, 0.28)}` : 'none',
    '--fr-card-glow-ambient': isBloomEnabled ? hexToRgba(glowColor, 0.35) : 'transparent',
    '--fr-border-text-color': s.cardBorderTextColor || borderColor || '#c4b5fd',
  };

  return (
    <div
      style={styleVars}
      className={[
        'fr-redeem-card',
        isPreview ? 'is-preview' : '',
        !isBorderEnabled ? 'no-border' : '',
        bgOpacity === 0 ? 'transparent-bg' : '',
        isTextBorder ? 'has-text-border' : '',
        hasBorderText ? 'has-border-text' : '',
        hasBorderText && s.cardBorderTextBloom !== false ? 'has-border-text-bloom' : '',
        !isPreview ? 'pulse' : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {isBloomEnabled && <div className="fr-card-glow" />}
      {hasBorderText && (
        <div className="fr-border-text-frame" aria-hidden="true">
          <span className="fr-border-text-edge fr-border-top">
            {Array.from({ length: 12 }).map((_, i) => (
              <span key={i}>{borderText}</span>
            ))}
          </span>
          <span className="fr-border-text-edge fr-border-bottom">
            {Array.from({ length: 12 }).map((_, i) => (
              <span key={i}>{borderText}</span>
            ))}
          </span>
        </div>
      )}
      <div className="fr-card-content-row">
        <span>
          <span className="fr-prefix-at">@</span>
          <span className="fr-viewer-name">{redemption?.displayName || redemption?.userName || 'Viewer99'}</span>
        </span>
        <span>
          {prefix && <span className="fr-prefix-hash">{prefix}</span>}
          <span className="fr-reward-title">{rewardText}</span>
        </span>
      </div>
    </div>
  );
}

export default function FirstRedeemerOverlay() {
  const { token: paramToken } = useParams();
  const [searchParams] = useSearchParams();
  const token = paramToken || searchParams.get('token');

  const [data, setData] = useState(null);
  const lastIdRef = useRef(null);

  useEffect(() => {
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';

    if (!document.getElementById('fr-google-fonts')) {
      const link = document.createElement('link');
      link.id = 'fr-google-fonts';
      link.rel = 'stylesheet';
      link.href =
        'https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@400;600;700&family=Kanit:wght@300;400;500;600;700&family=Mitr:wght@400;500;600&family=Outfit:wght@400;600;700;800&family=Prompt:wght@400;500;600;700&family=Sarabun:wght@400;500;600;700&display=swap';
      document.head.appendChild(link);
    }

    if (!token) return;
    let cancelled = false;

    const poll = async () => {
      try {
        const res = await apiRequest(`/api/first-redeemer/overlay/${encodeURIComponent(token)}`);
        if (cancelled) return;
        const latest = res?.session?.latestRedemption || null;
        if (latest?.id && latest.id !== lastIdRef.current) {
          if (lastIdRef.current !== null && res?.user?.soundEnabled) {
            playFirstRedeemerChime(res.user);
          }
          lastIdRef.current = latest.id;
        } else if (!latest) {
          lastIdRef.current = null;
        }
        setData(res);
      } catch {
        // ignore transient network errors
      }
    };

    poll();
    const timer = setInterval(poll, 3500);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [token]);

  const latest = data?.session?.latestRedemption;
  if (!token || !latest) {
    return <div className="min-h-screen bg-transparent" />;
  }

  return (
    <div className="min-h-screen bg-transparent">
      <div className="fr-overlay-container">
        <FirstRedeemerCard key={latest.id} settings={data.user} redemption={latest} />
      </div>
    </div>
  );
}

