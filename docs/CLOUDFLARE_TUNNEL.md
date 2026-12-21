# Cloudflare Tunnel Configuration Guide

To keep your local dashboard and management APIs private, **only expose `/api/fossabot/*`** through Cloudflare Tunnel—never expose the frontend (`5173`) or admin APIs publicly.

## Option A: Quick Tunnel (Testing)

Run `start-tunnel.bat` or:

```powershell
cloudflared tunnel --url http://127.0.0.1:8787
```

Use the generated `https://xxxx.trycloudflare.com` URL in Fossabot. Note that Quick Tunnel URLs change every time you restart `cloudflared`.

## Option B: Named Tunnel with Path Restriction (Recommended)

1. Authenticate `cloudflared`:
   ```powershell
   cloudflared tunnel login
   ```
2. Create a named tunnel:
   ```powershell
   cloudflared tunnel create spotify-queue
   ```
3. Create `%USERPROFILE%\.cloudflared\config.yml` with path-restricted ingress rules so **only `/api/fossabot/*`** is reachable from the internet:
   ```yaml
   tunnel: <YOUR-TUNNEL-ID>
   credentials-file: C:\Users\<YOUR-USER>\.cloudflared\<YOUR-TUNNEL-ID>.json

   ingress:
     - hostname: sr.yourdomain.com
       path: ^/api/fossabot/.*$
       service: http://127.0.0.1:8787
     - service: http_status:404
   ```
4. Route DNS and run the tunnel:
   ```powershell
   cloudflared tunnel route dns spotify-queue sr.yourdomain.com
   cloudflared tunnel run spotify-queue
   ```

With this configuration:
- `https://sr.yourdomain.com/api/fossabot/sr` → forwarded to your local backend
- `https://sr.yourdomain.com/api/settings` → returns `404` publicly
- `http://localhost:5173` → stays 100% local on your PC

