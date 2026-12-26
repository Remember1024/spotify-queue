import React, { useState } from 'react';
import { CheckCircle2, Cloud, Copy, Database, Gift, Radio, TriangleAlert } from 'lucide-react';

export default function StatusTab({ health, spotifyStatus, channel }) {
  const [copiedCmd, setCopiedCmd] = useState('');
  const origin = window.location.origin;
  const token = channel?.overlayToken || '';

  const commands = [
    { name: '!sr', template: `$(customapi ${origin}/api/fossabot/sr?q=$(querystring))` },
    { name: '!song', template: `$(customapi ${origin}/api/fossabot/song)` },
    { name: '!queue', template: `$(customapi ${origin}/api/fossabot/queue)` },
    { name: '!skip', template: `$(customapi ${origin}/api/fossabot/skip)` },
    { name: '!help', template: `$(customapi ${origin}/api/fossabot/help)` },
  ];

  const nightbotCommands = token
    ? [
        { name: '!sr', template: `$(urlfetch ${origin}/api/chat/${token}/sr?q=$(querystring))` },
        { name: '!song', template: `$(urlfetch ${origin}/api/chat/${token}/song)` },
        { name: '!q / !queue', template: `$(urlfetch ${origin}/api/chat/${token}/queue)` },
        { name: '!skip', template: `$(urlfetch ${origin}/api/chat/${token}/skip)` },
        { name: '!help', template: `$(urlfetch ${origin}/api/chat/${token}/help)` },
      ]
    : [];

  const streamElementsCommands = token
    ? [
        {
          name: '!sr',
          template: `\${customapi.${origin}/api/chat/${token}/sr?user=\${sender}&q=\${pathescape \${1:}}}`,
        },
        { name: '!song', template: `\${customapi.${origin}/api/chat/${token}/song}` },
        { name: '!q / !queue', template: `\${customapi.${origin}/api/chat/${token}/queue}` },
        {
          name: '!skip',
          template: `\${customapi.${origin}/api/chat/${token}/skip?user=\${sender}}`,
        },
      ]
    : [];

  const copyText = async (name, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCmd(name);
      setTimeout(() => setCopiedCmd(''), 1500);
    } catch {
      // ignore
    }
  };

  const StatusBadge = ({ ok, labelOk = 'Healthy', labelFail = 'Issue' }) => (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
        ok ? 'bg-spotify-green/15 text-spotify-green' : 'bg-amber-500/15 text-amber-300'
      }`}
    >
      {ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <TriangleAlert className="h-3.5 w-3.5" />}
      {ok ? labelOk : labelFail}
    </span>
  );

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-semibold text-white flex items-center gap-2">
              <Cloud className="h-4 w-4 text-zinc-400" />
              Cloudflare Worker
            </span>
            <StatusBadge ok={health?.status === 'ok'} labelOk="Online 24/7" labelFail="Degraded" />
          </div>
          <p className="text-xs text-zinc-400">Serverless edge API</p>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-semibold text-white flex items-center gap-2">
              <Database className="h-4 w-4 text-zinc-400" />
              Cloudflare D1
            </span>
            <StatusBadge
              ok={health?.database === 'connected'}
              labelOk="Connected"
              labelFail="Error"
            />
          </div>
          <p className="text-xs text-zinc-400">Multi-tenant SQLite persistence</p>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-semibold text-white flex items-center gap-2">
              <Radio className="h-4 w-4 text-spotify-green" />
              Spotify Web API
            </span>
            <StatusBadge
              ok={Boolean(spotifyStatus?.connected && spotifyStatus?.apiReachable)}
              labelOk="Connected"
              labelFail={spotifyStatus?.connected ? 'API Error' : 'Not Connected'}
            />
          </div>
          <p className="text-xs text-zinc-400">
            {spotifyStatus?.lastError
              ? `Last error: ${spotifyStatus.lastError}`
              : spotifyStatus?.activeDevice
              ? `Device: ${spotifyStatus.activeDevice.name}`
              : 'Waiting for active Spotify device'}
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-semibold text-white flex items-center gap-2">
              <Gift className="h-4 w-4 text-twitch-purple" />
              Twitch EventSub (Channel Points)
            </span>
            <StatusBadge
              ok={Boolean(channel?.eventsubActive && channel?.rewardId)}
              labelOk="Subscribed"
              labelFail="Not Linked"
            />
          </div>
          <p className="text-xs text-zinc-400">
            {channel?.rewardTitle
              ? `Reward: ${channel.rewardTitle}`
              : 'Create or select a reward in the Overview tab'}
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-white">Optional Fossabot Chat Commands</h2>
          <p className="text-xs text-zinc-400">
            If you also want chat commands alongside Channel Points, paste these into Fossabot:
          </p>
        </div>

        <div className="space-y-2">
          {commands.map((cmd) => (
            <div
              key={cmd.name}
              className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/70 px-4 py-2.5"
            >
              <div className="min-w-0">
                <span className="text-xs font-bold text-twitch-purple mr-2">{cmd.name}</span>
                <code className="text-xs text-zinc-300 break-all">{cmd.template}</code>
              </div>
              <button
                onClick={() => copyText(cmd.name, cmd.template)}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 px-2.5 py-1 text-xs text-zinc-200 shrink-0"
              >
                <Copy className="h-3 w-3" />
                {copiedCmd === cmd.name ? 'Copied' : 'Copy'}
              </button>
            </div>
          ))}
        </div>
      </div>

      {nightbotCommands.length > 0 && (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-white">Nightbot Commands</h2>
            <p className="text-xs text-zinc-400">
              Works out-of-the-box with Nightbot using your channel&apos;s private token:
            </p>
          </div>

          <div className="space-y-2">
            {nightbotCommands.map((cmd) => (
              <div
                key={`nb-${cmd.name}`}
                className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/70 px-4 py-2.5"
              >
                <div className="min-w-0">
                  <span className="text-xs font-bold text-sky-400 mr-2">{cmd.name}</span>
                  <code className="text-xs text-zinc-300 break-all">{cmd.template}</code>
                </div>
                <button
                  onClick={() => copyText(`nb-${cmd.name}`, cmd.template)}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 px-2.5 py-1 text-xs text-zinc-200 shrink-0"
                >
                  <Copy className="h-3 w-3" />
                  {copiedCmd === `nb-${cmd.name}` ? 'Copied' : 'Copy'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {streamElementsCommands.length > 0 && (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-white">StreamElements / Other Bots</h2>
            <p className="text-xs text-zinc-400">
              Paste into StreamElements (or adapt the URL for Streamlabs / WizeBot):
            </p>
          </div>

          <div className="space-y-2">
            {streamElementsCommands.map((cmd) => (
              <div
                key={`se-${cmd.name}`}
                className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/70 px-4 py-2.5"
              >
                <div className="min-w-0">
                  <span className="text-xs font-bold text-emerald-400 mr-2">{cmd.name}</span>
                  <code className="text-xs text-zinc-300 break-all">{cmd.template}</code>
                </div>
                <button
                  onClick={() => copyText(`se-${cmd.name}`, cmd.template)}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 px-2.5 py-1 text-xs text-zinc-200 shrink-0"
                >
                  <Copy className="h-3 w-3" />
                  {copiedCmd === `se-${cmd.name}` ? 'Copied' : 'Copy'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
