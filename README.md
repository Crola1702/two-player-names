# Two Player Games

34 mini-games for two people sharing one phone. Plain HTML, CSS and ES modules, no build step, works offline once installed.

Blue plays from the bottom, red from the top. Keyboard fallback: blue uses arrows + Enter, red uses WASD + Space.

## Run

    python3 -m http.server 8000    # then open http://localhost:8000

## Test

    node --test

## Publish

Push to GitHub and enable Pages (branch `main`, root). All URLs are relative, so it works under `/two-player-names/`.

Open it on the phone, then use "Install app" (Android) or Share, "Add to Home Screen" (iOS).

After adding or renaming a file, update the list in `sw.js` (a test checks it).

Windows has no flag emoji, so Matching País shows country codes there.
