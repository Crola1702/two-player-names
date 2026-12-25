export const CSS = `
.bk-screen, .bk-panel { position: absolute; inset: 0; display: flex; overflow-y: auto; padding: 10px; text-align: center; }
.bk-screen { background: var(--bg); }
.bk-panel { background: #0b0c1ae0; z-index: 5; padding: 10px calc(10px + var(--r)) 10px calc(10px + var(--l)); }
#play .bk-screen, #play .bk-screen *, #play .bk-panel, #play .bk-panel * { touch-action: pan-y; }
.bk-box { margin: auto; width: 100%; max-width: 460px; display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; align-content: center; }
.bk-box h2, .bk-box p, .bk-sens { width: 100%; }
.bk-box h2 { font-size: 26px; font-weight: 900; }
.bk-box p { font-size: 15px; line-height: 1.35; }
.bk-note { color: #ffe36b; font-weight: 700; }
.bk-note:empty { display: none; }
.bk-box button { flex: 1 1 130px; min-height: 48px; padding: 0 12px; font-weight: 800; }
.bk-box button.bk-main { flex-basis: 100%; background: #2fbf71; font-size: 18px; }
.bk-sens { display: flex; align-items: center; gap: 12px; font-size: 14px; font-weight: 700; justify-content: center; }
.bk-sens input { flex: 1; max-width: 220px; height: 40px; }

.bk { position: fixed; left: 0; top: 0; width: 100vw; width: 100dvw; height: 100vh; height: 100dvh; overflow: hidden; background: #24305a;
  --t: env(safe-area-inset-top); --r: env(safe-area-inset-right); --b: env(safe-area-inset-bottom); --l: env(safe-area-inset-left); }
/* A portrait screen that will not turn: draw the match a quarter turn clockwise. */
.bk.rot { left: 100vw; left: 100dvw; width: 100vh; width: 100dvh; height: 100vw; height: 100dvw; transform-origin: 0 0; transform: rotate(90deg);
  --t: env(safe-area-inset-right); --r: env(safe-area-inset-bottom); --b: env(safe-area-inset-left); --l: env(safe-area-inset-top); }
.bk-hud { position: absolute; inset: var(--t) var(--r) var(--b) var(--l); pointer-events: none; font-weight: 800; text-shadow: 0 1px 3px #000; }
.bk-hud > * { position: absolute; }
.bk-vitals { left: 10px; top: 8px; display: flex; gap: 8px; font-size: 20px; }
.bk-vitals div, .bk-ammo, .bk-score > * { background: #0b0c1aa8; border-radius: 10px; padding: 3px 10px; }
.bk-score { left: 50%; top: 8px; transform: translateX(-50%); display: flex; gap: 6px; align-items: center; white-space: nowrap; font-size: 16px; }
.bk-score small { font-size: 13px; }
.bk-ammo { left: 50%; bottom: 8px; transform: translateX(-50%); display: flex; gap: 8px; align-items: baseline; white-space: nowrap; font-size: 20px; }
.bk-ammo small { font-size: 12px; opacity: .85; }
.bk-msg { left: 0; right: 0; top: 54px; text-align: center; font-size: 17px; color: #ffe36b; }
.bk-cross { left: 50%; top: 50%; width: 4px; height: 4px; margin: -2px; border-radius: 50%; background: #fff; box-shadow: 0 0 0 1px #000,
  -9px 0 0 #fff, 9px 0 0 #fff, 0 -9px 0 #fff, 0 9px 0 #fff; }
.bk-mark { left: 50%; top: 50%; transform: translate(-50%, -50%); font-size: 32px; opacity: 0; }
.bk-dir { left: 50%; top: 50%; width: 0; height: 0; opacity: 0; }
.bk-dir i { position: absolute; left: -34px; top: -84px; width: 68px; height: 16px; border-top: 7px solid var(--red); border-radius: 50% 50% 0 0; }
.bk-hurt { position: absolute; inset: 0; pointer-events: none; opacity: 0; box-shadow: inset 0 0 60px 14px #ff4d5ecc; }
.bk-stick { position: absolute; left: calc(84px + var(--l)); top: calc(100% - 84px - var(--b)); width: 104px; height: 104px; margin: -52px;
  border-radius: 50%; border: 2px solid #ffffff90; background: #0b0c1a50; opacity: .55; pointer-events: none; display: grid; place-items: center; }
.bk-stick i { width: 46px; height: 46px; border-radius: 50%; background: #fff; opacity: .8; }
.bk button.bk-btn { position: absolute; width: 62px; height: 62px; border-radius: 50%; font-size: 26px; font-weight: 900; background: #1b1d3ab0;
  border: 2px solid #ffffffa0; }
.bk button.bk-fire { right: calc(22px + var(--r)); bottom: calc(46px + var(--b)); width: 92px; height: 92px; font-size: 19px; background: #ff4d5eb0; }
.bk-jump { right: calc(30px + var(--r)); bottom: calc(152px + var(--b)); }
.bk-reload { right: calc(128px + var(--r)); bottom: calc(18px + var(--b)); }
.bk-next { right: calc(128px + var(--r)); bottom: calc(96px + var(--b)); }
.bk button.bk-btn.on { filter: brightness(1.5); transform: scale(.94); }
.bk-pause { position: absolute; right: calc(8px + var(--r)); top: calc(8px + var(--t)); width: 56px; height: 44px; font-weight: 900; background: #0b0c1aa8; }
`;
