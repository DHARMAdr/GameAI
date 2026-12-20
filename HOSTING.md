# Hosting a Crystal Realms server

The same steps are shown inside the game under Multiplayer -> "How to host a server".

## Easiest: from the desktop app
Multiplayer -> How to host -> **Start server here**. It prints your address (for example `192.168.1.20:8787`).

## Stand-alone
```
npm install
node server/server.js --port 8787 --name "My Realm" --max 16 --seed 1337
```
Options (or env `CR_PORT CR_NAME CR_SEED CR_MAX CR_SAVE CR_MOTD`): `--save file.json`, `--motd "text"`.
The world is saved every 60 s and on Ctrl+C.

## Letting friends join
* Same Wi-Fi/LAN: friends add `YOUR-LAN-IP:8787`.
* Over the internet: forward TCP port 8787 on your router to your PC, then friends add `YOUR-PUBLIC-IP:8787`.
  Or use a tunnel (e.g. Tailscale, ngrok) or a cheap VPS and run the same command there.
* A browser can also open `http://YOUR-IP:8787` directly; the server serves the game files.
* HTTPS pages can only connect to `wss://` servers - use a reverse proxy (Caddy/nginx) with TLS if you host the web build on HTTPS.

## Security notes
No accounts or passwords yet; anyone with the address can join. Keep the server private or behind a firewall
until you add authentication. The server limits message rate and validates crystal collection (one winner).
