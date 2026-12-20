# Crystal Realms

An open-world crystal-collecting game. Play offline or on a multiplayer server.
A 25 km x 25 km land shaped like Australia, with deserts, snow mountains, rainforest,
lakes, waterfalls, caves, a volcano, 1800s villages and cities, ruins, and NPC villagers
who live, work and improve their towns on their own.

## Install (no terminal needed)
Open the **Actions** tab on GitHub -> *Build Windows app* -> *Run workflow*, then download `Crystal-Realms-Windows-Installer` from the finished run, unzip, and run the `.exe`. Press **Quick Play**: it joins a server if one is found, otherwise you play offline with NPC villagers.

## Developer quick start
```
npm install          # installs three.js + ws (and Electron for the desktop window)
npm run desktop      # borderless desktop app (offline play + host a server from the menu)
npm run server       # OR: a stand-alone server; then open http://localhost:8787 in a browser
npm test             # world, NPC-sim and server tests
```
No Electron? `npm run server` and open `http://localhost:8787` - the game works in any modern browser.

## How to play
| Key | Action |
|---|---|
| W A S D / arrows | move (Shift run, Space jump, Ctrl dive) |
| Mouse | look 360 degrees (click the game to capture the mouse) |
| F | use: enter a cave, open a shop, leave a cave |
| R | craft: merge 5 crystals of one element into a shape, then click to place it (Q/E change shape) |
| G | sense the nearest crystal | I inventory | M world map | T chat (online) |
| U | unstuck: moves you to a safe spot | F5 quick save | Esc menu |

Walk near a glowing crystal to collect it. Sell crystals at shops (door of a Shop building, or a
ruin merchant tent) for coins. Elements: Nature (forests), Water (lakes/sea), Fire (volcano),
Ice (snow), Wind (mountain summits), Earth (rocks, caves).

## Multiplayer
See [HOSTING.md](HOSTING.md). In the game: Multiplayer -> Add server -> enter `address:port`.

## Project docs
[PROJECT.md](PROJECT.md) holds the whole design history and is meant to be handed to Claude for future work.
