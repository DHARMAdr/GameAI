# Security - Crystal Realms
## What is protected
- **Server:** messages are size-limited (64 KB) and flood-limited; player names are cleaned of control characters and HTML; at most 4 connections per IP (`--max-per-ip`); silent sockets are dropped after 8 s; optional password (`--password` or env `CR_PASSWORD`, compared in constant time); static files cannot escape the web folder, dotfiles are blocked; security headers and a Content-Security-Policy are sent; the server is authoritative for crystals, placed blocks and village stock.
- **Desktop app (Electron):** context isolation on, node integration off, sandbox on, DevTools off in packaged builds, no new windows, navigation locked to the app, only needed permissions granted, files served only from the web folder.
- **Web:** the page is served with CSP, `nosniff`, no framing, and a strict referrer policy. Chat is displayed as text (never HTML).
## Honest limits - read this
- **A game that runs in the player's own browser or app cannot be made un-hackable.** Anyone can read and edit the JavaScript, change their local save, or modify their own copy. Obfuscation only slows people down. The real defence is for the *server* to decide what counts, which is true for crystals, blocks and village stock but **not yet for movement speed, flight, combat damage or inventory charges** (they are trusted from the client). Fix this before running public competitive servers (see docs/ROADMAP.md: server-side movement checks, damage validation, charge accounting).
- Saves are plain JSON in local storage; editing them only affects the editor's own offline game.
- Passwords are sent over `ws://` unless you put the server behind HTTPS/WSS (use a reverse proxy such as Caddy or nginx).
- Releases are not code-signed; Windows SmartScreen will warn. Signing needs a paid certificate.
## Reporting
Open an issue at https://github.com/DHARMAdr/GameAI (do not post exploit details publicly; ask for a private channel first).
