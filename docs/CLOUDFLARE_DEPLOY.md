# Cloudflare 24/7 Multi-User Deployment Guide

This guide deploys the **Multi-User Twitch Channel Points + Spotify Song Request** app to **Cloudflare Workers + Cloudflare D1** (Frontend + Backend in one 24/7 serverless deployment, no UptimeRobot needed).

---

## 1. Prerequisites
- A free [Cloudflare](https://dash.cloudflare.com/) account
- A [Twitch Developer](https://dev.twitch.tv/console) application
- A [Spotify Developer](https://developer.spotify.com/dashboard) application

---

## 2. Create D1 Database & Apply Migrations

1. Log in to Wrangler:
   ```powershell
   npx wrangler login
   ```
2. Create the D1 database:
   ```powershell
   cd worker
   npx wrangler d1 create twitch_spotify_db
   ```
3. Copy the `database_id` from the output and paste it into `worker/wrangler.toml`:
   ```toml
   database_id = "your-d1-database-id"
   ```
4. Apply the SQL schema to production D1:
   ```powershell
   npm run db:migrate:remote
   ```

---

## 3. Configure Secrets on Cloudflare

Run these inside `worker/`:
```powershell
npx wrangler secret put APP_BASE_URL
# Example: https://twitch-spotify-queue.your-subdomain.workers.dev

npx wrangler secret put SESSION_SECRET
# Generate with: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

npx wrangler secret put TWITCH_CLIENT_ID
npx wrangler secret put TWITCH_CLIENT_SECRET
npx wrangler secret put TWITCH_EVENTSUB_SECRET
# Any random 32+ char string

npx wrangler secret put SPOTIFY_CLIENT_ID
npx wrangler secret put SPOTIFY_CLIENT_SECRET
```

---

## 4. Configure OAuth Redirect URIs

Replace `<YOUR_WORKER_URL>` with your `APP_BASE_URL` (e.g., `https://twitch-spotify-queue.your-subdomain.workers.dev`):

- **Twitch Developer Console → OAuth Redirect URLs**:
  ```text
  <YOUR_WORKER_URL>/api/auth/twitch/callback
  ```
- **Spotify Developer Dashboard → Redirect URIs**:
  ```text
  <YOUR_WORKER_URL>/api/spotify/callback
  ```

---

## 5. Build & Deploy

From the project root:
```powershell
npm run deploy
```

Your 24/7 multi-user web app is now live!
- Any Twitch Affiliate/Partner can open `<YOUR_WORKER_URL>`, click **Sign in with Twitch**, connect **Spotify**, click **Create "Song Request (Spotify)" Reward**, and paste their unique **OBS Overlay URL** (`/overlay/<token>`) into OBS Studio.
- When a viewer redeems that Channel Point reward and pastes a Spotify track link, Twitch EventSub pushes the redemption to your Cloudflare Worker, which adds the song to the streamer's Spotify queue and automatically marks the redemption as **Fulfilled** (or **Canceled / Refunded** if the link is invalid or duplicate!).

