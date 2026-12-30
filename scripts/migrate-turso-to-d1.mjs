/**
 * One-time migration script: Pulls users, presets, whitelist words, and sessions
 * from Turso (REMEMBER-Redeem-Overlay) into Cloudflare D1 without overwriting
 * existing Spotify Queue presets or overlay tokens.
 *
 * Usage:
 *   node scripts/migrate-turso-to-d1.mjs [--remote]
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  const env = {};
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue;
    const idx = trimmed.indexOf('=');
    const k = trimmed.slice(0, idx).trim();
    const v = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
    env[k] = v;
  }
  return env;
}

const legacyEnv = loadEnvFile('F:\\projectcoding\\REMEMBER-Redeem-Overlay\\.env');
const tursoUrlRaw = process.env.TURSO_DATABASE_URL || legacyEnv.TURSO_DATABASE_URL || '';
const tursoAuthToken = process.env.TURSO_AUTH_TOKEN || legacyEnv.TURSO_AUTH_TOKEN || '';

if (!tursoUrlRaw || !tursoAuthToken) {
  console.error('[Turso Migrate] Missing TURSO_DATABASE_URL or TURSO_AUTH_TOKEN.');
  process.exit(1);
}

const tursoHttpUrl = tursoUrlRaw.replace(/^libsql:\/\//i, 'https://').replace(/\/+$/, '');

async function queryTurso(sql) {
  const res = await fetch(`${tursoHttpUrl}/v2/pipeline`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${tursoAuthToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      requests: [{ type: 'execute', stmt: { sql } }, { type: 'close' }],
    }),
  });
  if (!res.ok) {
    throw new Error(`Turso HTTP ${res.status}: ${await res.text()}`);
  }
  const json = await res.json();
  const result = json.results?.[0]?.response?.result;
  if (!result) return [];
  const cols = result.cols.map((c) => c.name);
  return (result.rows || []).map((row) => {
    const obj = {};
    cols.forEach((col, i) => {
      const cell = row[i];
      obj[col] = cell?.type === 'null' ? null : cell?.value ?? null;
    });
    return obj;
  });
}

function sqlVal(v) {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'NULL';
  return `'${String(v).replace(/'/g, "''")}'`;
}

async function main() {
  console.log('[Turso Migrate] Fetching users and sessions from Turso...');
  const users = await queryTurso('SELECT * FROM users');
  const sessions = await queryTurso('SELECT * FROM user_sessions').catch(() => []);
  console.log(`[Turso Migrate] Found ${users.length} user(s) and ${sessions.length} session(s).`);

  if (users.length === 0) {
    console.log('[Turso Migrate] Nothing to migrate.');
    return;
  }

  const now = Date.now();
  const statements = [];

  for (const u of users) {
    const login = String(u.login || '').toLowerCase();
    const displayName = u.display_name || login;
    const fallbackToken = u.overlay_token || `usr_${u.id}`;

    // Insert channel if missing; NEVER overwrite existing Spotify Queue overlay_token
    statements.push(`
INSERT INTO channels (
  twitch_user_id, twitch_login, twitch_display_name, twitch_avatar_url,
  twitch_access_token_enc, twitch_refresh_token_enc, twitch_token_expires_at,
  overlay_token, created_at, updated_at
) VALUES (
  ${sqlVal(u.id)}, ${sqlVal(login)}, ${sqlVal(displayName)}, ${sqlVal(u.profile_image_url || '')},
  ${sqlVal('')}, ${sqlVal('')}, 0,
  ${sqlVal(fallbackToken)}, ${now}, ${now}
)
ON CONFLICT(twitch_user_id) DO UPDATE SET
  twitch_display_name = COALESCE(NULLIF(channels.twitch_display_name, ''), excluded.twitch_display_name),
  twitch_avatar_url = COALESCE(NULLIF(channels.twitch_avatar_url, ''), excluded.twitch_avatar_url);
`.trim());

    statements.push(`
INSERT OR IGNORE INTO channel_settings (channel_id, updated_at) VALUES (${sqlVal(u.id)}, ${now});
`.trim());

    statements.push(`
INSERT INTO first_redeemer_settings (
  channel_id, enabled, legacy_overlay_token, eventsub_active,
  badge_text, badge_color, badge_bg_color, font_family, font_size_scale,
  viewer_color, at_color, hash_color, reward_color,
  text_border_enabled, text_border_color, text_border_width,
  border_enabled, bloom_enabled, shadow_enabled, card_shadow_color,
  reward_prefix, reward_text_mode, custom_reward_text,
  card_theme, card_bg_color, card_bg_opacity, card_border_color,
  card_border_text, card_border_text_gap, card_border_text_bloom,
  card_border_text_color, card_border_bloom, card_glow_color, card_radius,
  whitelist_words, sound_enabled, custom_sound_data, sound_volume, updated_at
) VALUES (
  ${sqlVal(u.id)}, 1, ${sqlVal(u.overlay_token || null)}, 0,
  ${sqlVal(u.badge_text || '👑 1ST REDEEMER')},
  ${sqlVal(u.badge_color || '#fbbf24')},
  ${sqlVal(u.badge_bg_color || 'rgba(245, 158, 11, 0.22)')},
  ${sqlVal(u.font_family || 'Kanit')},
  ${Number(u.font_size_scale ?? 1.0)},
  ${sqlVal(u.viewer_color || '#ffffff')},
  ${sqlVal(u.at_color || u.badge_color || '#fbbf24')},
  ${sqlVal(u.hash_color || u.card_border_color || '#c4b5fd')},
  ${sqlVal(u.reward_color || '#ffffff')},
  ${Number(u.text_border_enabled ?? 0)},
  ${sqlVal(u.text_border_color || '#000000')},
  ${sqlVal(u.text_border_width || '2px')},
  ${Number(u.border_enabled ?? 1)},
  ${Number(u.bloom_enabled ?? 1)},
  ${Number(u.shadow_enabled ?? 1)},
  ${sqlVal(u.card_shadow_color || '#000000')},
  ${sqlVal(u.reward_prefix ?? '#')},
  ${sqlVal(u.reward_text_mode || 'twitch')},
  ${sqlVal(u.custom_reward_text || u.badge_text || '👑 1ST REDEEMER')},
  ${sqlVal(u.card_theme || 'purple')},
  ${sqlVal(u.card_bg_color || '#1c1030')},
  ${Number(u.card_bg_opacity ?? 0.94)},
  ${sqlVal(u.card_border_color || '#c4b5fd')},
  ${sqlVal(u.card_border_text || '')},
  ${Number(u.card_border_text_gap ?? 16)},
  ${Number(u.card_border_text_bloom ?? 1)},
  ${sqlVal(u.card_border_text_color || u.card_border_color || '#c4b5fd')},
  ${Number(u.card_border_bloom ?? 0)},
  ${sqlVal(u.card_glow_color || '#a855f7')},
  ${sqlVal(u.card_radius || '16px')},
  ${sqlVal(u.whitelist_words || '[]')},
  ${Number(u.sound_enabled ?? 1)},
  ${sqlVal(u.custom_sound_data || '')},
  ${Number(u.sound_volume ?? 0.7)},
  ${now}
)
ON CONFLICT(channel_id) DO UPDATE SET
  legacy_overlay_token = COALESCE(excluded.legacy_overlay_token, first_redeemer_settings.legacy_overlay_token),
  badge_text = excluded.badge_text,
  badge_color = excluded.badge_color,
  badge_bg_color = excluded.badge_bg_color,
  font_family = excluded.font_family,
  font_size_scale = excluded.font_size_scale,
  viewer_color = excluded.viewer_color,
  at_color = excluded.at_color,
  hash_color = excluded.hash_color,
  reward_color = excluded.reward_color,
  text_border_enabled = excluded.text_border_enabled,
  text_border_color = excluded.text_border_color,
  text_border_width = excluded.text_border_width,
  border_enabled = excluded.border_enabled,
  bloom_enabled = excluded.bloom_enabled,
  shadow_enabled = excluded.shadow_enabled,
  card_shadow_color = excluded.card_shadow_color,
  reward_prefix = excluded.reward_prefix,
  reward_text_mode = excluded.reward_text_mode,
  custom_reward_text = excluded.custom_reward_text,
  card_theme = excluded.card_theme,
  card_bg_color = excluded.card_bg_color,
  card_bg_opacity = excluded.card_bg_opacity,
  card_border_color = excluded.card_border_color,
  card_border_text = excluded.card_border_text,
  card_border_text_gap = excluded.card_border_text_gap,
  card_border_text_bloom = excluded.card_border_text_bloom,
  card_border_text_color = excluded.card_border_text_color,
  card_border_bloom = excluded.card_border_bloom,
  card_glow_color = excluded.card_glow_color,
  card_radius = excluded.card_radius,
  whitelist_words = excluded.whitelist_words,
  sound_enabled = excluded.sound_enabled,
  custom_sound_data = excluded.custom_sound_data,
  sound_volume = excluded.sound_volume,
  updated_at = excluded.updated_at;
`.trim());
  }

  for (const s of sessions) {
    statements.push(`
INSERT INTO first_redeemer_sessions (
  channel_id, session_id, is_streaming, stream_started_at, latest_redemption, redemption_count, updated_at
) VALUES (
  ${sqlVal(s.user_id)},
  ${sqlVal(s.session_id || null)},
  ${Number(s.is_streaming ?? 0)},
  ${sqlVal(s.stream_started_at || null)},
  ${sqlVal(s.latest_redemption || null)},
  ${Number(s.redemption_count ?? 0)},
  ${now}
)
ON CONFLICT(channel_id) DO UPDATE SET
  session_id = excluded.session_id,
  is_streaming = excluded.is_streaming,
  stream_started_at = excluded.stream_started_at,
  latest_redemption = excluded.latest_redemption,
  redemption_count = excluded.redemption_count,
  updated_at = excluded.updated_at;
`.trim());
  }

  const tmpSqlPath = path.join(os.tmpdir(), `turso-to-d1-${Date.now()}.sql`);
  fs.writeFileSync(tmpSqlPath, statements.join('\n'), 'utf8');
  const isRemote = process.argv.includes('--remote');
  const flag = isRemote ? '--remote' : '--local';

  console.log(`[Turso Migrate] Applying ${statements.length} SQL statements to D1 (${flag})...`);
  execSync(
    `npm --workspace=worker exec -- wrangler d1 execute twitch_spotify_db ${flag} --file="${tmpSqlPath}" --yes`,
    { cwd: rootDir, stdio: 'inherit' }
  );

  try {
    fs.unlinkSync(tmpSqlPath);
  } catch {}
  console.log('[Turso Migrate] Done! All presets and whitelist settings migrated cleanly.');
}

main().catch((err) => {
  console.error('[Turso Migrate] Error:', err.message);
  process.exit(1);
});

