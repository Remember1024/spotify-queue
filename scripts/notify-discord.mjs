import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const out = {};
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue;
    const idx = trimmed.indexOf('=');
    const k = trimmed.slice(0, idx).trim();
    const v = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
    out[k] = v;
  }
  return out;
}

const devVars = loadEnvFile(path.join(rootDir, 'worker', '.dev.vars'));
const legacyEnv = loadEnvFile('F:\\projectcoding\\REMEMBER-Redeem-Overlay\\.env');

const webhookUrl = (
  process.env.DISCORD_WEBHOOK_URL ||
  devVars.DISCORD_WEBHOOK_URL ||
  legacyEnv.DISCORD_WEBHOOK_URL ||
  ''
).trim();

if (!webhookUrl) {
  console.log('[Discord Notify] DISCORD_WEBHOOK_URL is not set. Skipping deploy notification.');
  process.exit(0);
}

const mention = (
  process.env.DISCORD_MENTION ||
  devVars.DISCORD_MENTION ||
  legacyEnv.DISCORD_MENTION ||
  '@everyone'
).trim();

const appUrl = (
  process.env.APP_BASE_URL ||
  'https://twitch-spotify-queue.imm28653.workers.dev'
).trim();

let commitSha = '';
try {
  commitSha = execSync('git rev-parse --short HEAD', { cwd: rootDir, stdio: ['ignore', 'pipe', 'ignore'] })
    .toString()
    .trim();
} catch {}

const payload = {
  content: [
    mention,
    '🔔 **มีอัปเดตใหม่บนเว็บหลัก!** (Song Request + First Redeemer Overlay)',
    appUrl,
  ]
    .filter(Boolean)
    .join('\n'),
  allowed_mentions: { parse: ['everyone', 'roles', 'users'] },
  embeds: [
    {
      title: 'Twitch Song Request & First Redeemer — Deploy สำเร็จแล้ว',
      description: `เข้าใช้งานหรืออัปเดตลิงก์ OBS ได้ที่:\n👉 ${appUrl}`,
      url: appUrl,
      color: 0x9146ff,
      ...(commitSha ? { footer: { text: `Deploy commit: ${commitSha}` } } : {}),
      timestamp: new Date().toISOString(),
    },
  ],
};

try {
  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    console.warn(`[Discord Notify] Webhook returned ${res.status}`);
  } else {
    console.log('[Discord Notify] Deploy notification sent to Discord!');
  }
} catch (err) {
  console.warn('[Discord Notify] Failed:', err.message);
}

