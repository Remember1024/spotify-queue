@echo off
title Cloudflare Tunnel - Fossabot Endpoint
echo Exposing local backend http://127.0.0.1:8787 via Cloudflare Quick Tunnel...
echo Copy the https://*.trycloudflare.com URL and paste it into the Dashboard System Status tab.
echo Press Ctrl+C to stop the tunnel.
cloudflared tunnel --url http://127.0.0.1:8787
pause

