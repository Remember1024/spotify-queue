# Twitch Spotify Song Request System

A production-minded, local-first Twitch Spotify Song Request system built with Node.js, Express, SQLite, React, Vite, and Tailwind CSS. Runs locally on Windows alongside Spotify Desktop and OBS Studio, with official Fossabot Custom API token verification and an animated transparent OBS Browser Source overlay.

## Features

- **Spotify OAuth 2.0 (Authorization Code Flow)** with AES-256-GCM encrypted token storage in SQLite and automatic token refresh.
- **Official Fossabot Custom API Security**: Validates single-use `x-fossabot-customapitoken` headers via `api.fossabot.com/v2/customapi/validate/<token>` and verifies Twitch channel & user roles from Fossabot's context API (never trusts query parameters).
- **Configurable Request Rules**: Per-user request limits, user cooldowns, duplicate track prevention, explicit track filtering, allow/deny user lists, moderator bypass, and global pause/resume.
- **Twitch Chat Commands**: `!sr`, `!song`, `!queue`, `!skip` (vote threshold), `!remove` (mods only), and `!help`.
- **Modern Dark Dashboard**: Live playback status, queue management, request history, settings, user rules, and system health via Server-Sent Events (SSE).
- **OBS Browser Source Overlay**: Dedicated transparent overlay at `http://localhost:5173/overlay` with animated track transitions and optional "Next Up" display.

---

## 1. Project Structure

```text
twitch-spotify-queue/
├── backend/
│   ├── src/
│   │   ├── database/
│   │   │   └── db.js
│   │   ├── middleware/
│   │   │   ├── auth.js
│   │   │   └── fossabot.js
│   │   ├── routes/
│   │   │   ├── authRoutes.js
│   │   │   ├── fossabotRoutes.js
│   │   │   ├── songRequestRoutes.js
│   │   │   ├── spotifyRoutes.js
│   │   │   └── systemRoutes.js
│   │   ├── services/
│   │   │   ├── events.js
│   │   │   ├── queueService.js
│   │   │   └── spotifyService.js
│   │   ├── utils/
│   │   │   └── crypto.js
│   │   ├── config.js
│   │   └── server.js
│   ├── tests/
│   │   └── api.test.js
│   ├── data/
│   ├── .env.example
│   ├── Dockerfile
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── LoginModal.jsx
│   │   │   ├── OverviewTab.jsx
│   │   │   ├── QueueTab.jsx
│   │   │   ├── SettingsTab.jsx
│   │   │   └── StatusTab.jsx
│   │   ├── hooks/
│   │   │   └── useEventSource.js
│   │   ├── pages/
│   │   │   ├── Dashboard.jsx
│   │   │   └── Overlay.jsx
│   │   ├── utils/
│   │   │   └── api.js
│   │   ├── App.jsx
│   │   ├── index.css
│   │   └── main.jsx
│   ├── Dockerfile
│   ├── index.html
│   ├── postcss.config.js
│   ├── tailwind.config.js
│   ├── vite.config.js
│   └── package.json
├── docs/
│   └── CLOUDFLARE_TUNNEL.md
├── docker-compose.yml
├── package.json
├── start-dev.bat
├── start-tunnel.bat
└── README.md
```

---

## 2. Installation Instructions (Windows)

### Prerequisites
- **Node.js 20+** (Node 24+ recommended; uses built-in `node:sqlite`)
- **Spotify Premium** account + **Spotify Desktop** app running on Windows
- **Fossabot** connected to your Twitch channel
- **Cloudflare Tunnel (`cloudflared`)** (`winget install Cloudflare.cloudflared`)

### Setup Steps
1. Install dependencies from the project root:
   ```powershell
   npm install
   ```
2. Create your environment file:
   ```powershell
   Copy-Item backend\.env.example backend\.env
   ```
3. Edit `backend\.env` and set:
   - `ADMIN_PASSWORD`: Strong password for the web dashboard
   - `SESSION_SECRET`: A random 64-character hex string (you can generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)
   - `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET` (from Spotify Developer Dashboard)
   - `TWITCH_CHANNEL_LOGIN`: Your lowercase Twitch username
4. Start the backend and frontend:
   ```powershell
   npm run dev
   ```
   Or double-click `start-dev.bat`.
   - Dashboard: `http://localhost:5173`
   - Backend API: `http://127.0.0.1:8787`
   - OBS Overlay: `http://localhost:5173/overlay`

---

## 3. Spotify Developer Setup

1. Go to the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) and click **Create app**.
2. Fill in App Name (e.g., `Twitch Song Requests`) and App Description.
3. Under **Redirect URIs**, add:
   ```text
   http://127.0.0.1:8787/api/spotify/callback
   ```
   *(Note: Spotify requires `127.0.0.1` instead of `localhost` for loopback redirect URIs.)*
4. Check **Web API** under APIs used and save.
5. Copy the **Client ID** and **Client Secret** into `backend\.env`.
6. Open `http://localhost:5173`, log in with `ADMIN_PASSWORD`, and click **Connect Spotify**.

---

## 4. Cloudflare Tunnel Setup

Fossabot needs a public HTTPS URL to reach your local `/api/fossabot/*` endpoints.
- **Quick Test**: Run `start-tunnel.bat` (or `cloudflared tunnel --url http://127.0.0.1:8787`) and copy the `https://*.trycloudflare.com` URL.
- **Production / Permanent Setup**: See [docs/CLOUDFLARE_TUNNEL.md](docs/CLOUDFLARE_TUNNEL.md) to configure a named tunnel that **only exposes `/api/fossabot/*`** while blocking public access to the dashboard and management APIs.

---

## 5. Fossabot Command Configuration

In your Fossabot Dashboard → **Commands** → **Custom Commands**, create these commands (replace `<TUNNEL_URL>` with your Cloudflare Tunnel HTTPS URL):

| Command | User Level | Response Message |
| :--- | :--- | :--- |
| `!sr` | Everyone | `$(customapi <TUNNEL_URL>/api/fossabot/sr?q=$(querystring))` |
| `!song` | Everyone | `$(customapi <TUNNEL_URL>/api/fossabot/song)` |
| `!queue` | Everyone | `$(customapi <TUNNEL_URL>/api/fossabot/queue)` |
| `!skip` | Everyone | `$(customapi <TUNNEL_URL>/api/fossabot/skip)` |
| `!remove` | Moderator | `$(customapi <TUNNEL_URL>/api/fossabot/remove?q=$(querystring))` |
| `!help` | Everyone | `$(customapi <TUNNEL_URL>/api/fossabot/help)` |

> You can also generate and copy these exact commands from the **System Status** tab in the web dashboard.

---

## 6. OBS Browser Source Configuration

1. In OBS Studio, add a new **Browser** source.
2. Set **URL** to:
   ```text
   http://localhost:5173/overlay
   ```
3. Set **Width** to `420` and **Height** to `180`.
4. Leave **Custom CSS** empty (the overlay already has a transparent background).
5. Check **Shutdown source when not visible** (optional) and click **OK**.

*Note: The overlay displays track metadata only and does not capture or rebroadcast Spotify audio.*

---

## 7. Troubleshooting

- **"No active Spotify playback device found"**: Open Spotify Desktop on your PC and play/pause any track once so Spotify registers your PC as an active Connect device.
- **Spotify 403 Forbidden**: Ensure the connected Spotify account has **Spotify Premium** and all 3 scopes were accepted during OAuth.
- **Fossabot returns "Unauthorized: Missing or invalid Fossabot token"**: Make sure you are calling the endpoint from Twitch Chat via Fossabot `$(customapi ...)`, not directly from your browser. Also verify `TWITCH_CHANNEL_LOGIN` in `backend\.env` matches your channel's lowercase Twitch username.
- **Dashboard shows "ADMIN_PASSWORD is not set"**: Ensure `backend\.env` exists and `ADMIN_PASSWORD` is configured, then restart `npm run dev`.

