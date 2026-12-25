# Two Player Games

34 mini-games for two people sharing one phone, plus Bunker 1v1, a 3D duel on two phones. Plain HTML, CSS and ES modules, no build step, works offline once installed.

Blue plays from the bottom, red from the top. Keyboard fallback: blue uses arrows + Enter, red uses WASD + Space.

## Two phones

The phones connect directly over WebRTC and pair by scanning each other's QR code: no server, so both must be on the same wifi or hotspot. The camera needs HTTPS (or `localhost`).

A new two-phone game calls `pair(root, { app, version, signal })` from `js/net.js`, and exports `{ id, name, icon, rule, control, help, launch }` like `js/shooter/index.js`. Import it in `js/games/index.js`, add it to `GAMES` and to the "Two phones 3D" group. Bump `version` whenever its messages or rules change.

## Run

    python3 -m http.server 8000    # then open http://localhost:8000

## Test

    node --test

## Publish

Push to GitHub and enable Pages (branch `main`, root). All URLs are relative, so it works under `/two-player-names/`.

Open it on the phone, then use "Install app" (Android) or Share, "Add to Home Screen" (iOS).

After adding or renaming a file, update the list in `sw.js` (a test checks it).

Windows has no flag emoji, so Matching País shows country codes there.
