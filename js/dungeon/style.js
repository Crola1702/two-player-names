// Styles for the game screens, injected when the game opens.
export const CSS = `
.dd { flex: 1; min-height: 0; display: flex; flex-direction: column; position: relative; background: #121130; font-size: 14px; }
.dd.turned { transform: rotate(180deg); }
.dd button { min-height: 48px; font-size: 15px; font-weight: 800; line-height: 1.15; }
.dd button:disabled { opacity: .38; }
.dd .dd-main { background: linear-gradient(#f7b23b, #d9861c); color: #24140a; }
.dd-scroll { flex: 1; min-height: 0; overflow-y: auto; touch-action: pan-y !important; padding: 14px 14px 24px; }
.dd-scroll * { touch-action: pan-y !important; }
.dd-col { display: flex; flex-direction: column; gap: 10px; max-width: 420px; margin: 0 auto; }
.dd h2 { font-size: 27px; font-weight: 900; text-align: center; letter-spacing: .5px; }
.dd h3 { font-size: 15px; font-weight: 900; text-transform: uppercase; letter-spacing: 1px; opacity: .85; }
.dd p { line-height: 1.35; }
.dd-sub { text-align: center; opacity: .8; }
.dd-panel { background: #201e47; border-radius: 16px; padding: 12px; display: flex; flex-direction: column; gap: 8px; border: 1px solid #ffffff14; }
.dd-row { display: flex; gap: 8px; }
.dd-row > * { flex: 1; min-width: 0; }
.dd input[type=text] { min-height: 48px; border-radius: 12px; border: 2px solid #ffffff33; background: #100f2b; color: #fff; font: inherit; font-size: 18px; text-align: center; text-transform: uppercase; letter-spacing: 3px; user-select: text; -webkit-user-select: text; }
.dd .dd-check { display: flex; gap: 10px; align-items: center; min-height: 48px; font-weight: 700; }
.dd-check input { width: 24px; height: 24px; flex: none; }
.dd-error { color: #ff9b9b; text-align: center; font-weight: 700; }
.dd-hero { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 8px 4px; border-bottom: 4px solid var(--team); }
.dd-hero i { font-style: normal; font-size: 30px; }
.dd-hero small { font-size: 14px; font-weight: 600; opacity: .75; }
.dd-t0 { --team: #3b9dff; }
.dd-t1 { --team: #ff4d5e; }
.dd-t2 { --team: #a06fc0; }
.dd-mine .dd-bottom { border-top-color: #ffe36b; box-shadow: inset 0 0 0 2px #ffe36b; }
.dd-quiet { position: absolute; left: 12px; right: 12px; bottom: 170px; z-index: 6; margin: 0 auto; width: fit-content; max-width: 90%; background: #0b0a22f2; border: 2px solid #ffe36b; border-radius: 12px; padding: 8px 14px; font-weight: 800; font-size: 14px; text-align: center; pointer-events: none; }
.dd-quiet:empty { display: none; }

.dd-top { display: flex; align-items: stretch; gap: 6px; padding: 4px 6px; background: var(--team, #2a2850); }
.dd-who { flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: center; padding: 0 6px; text-shadow: 0 1px 3px #000a; }
.dd-who b { font-size: 17px; font-weight: 900; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dd-who small { font-size: 14px; font-weight: 700; }
.dd-top button { flex: none; width: 48px; min-height: 44px !important; background: #0007; }
.dd-order { display: flex; gap: 4px; padding: 4px 6px; overflow: hidden; background: #0d0c24; flex: none; }
.dd-chip { flex: none; width: 34px; min-height: 36px !important; padding: 0; font-size: 18px !important; border-radius: 8px !important; border-bottom: 4px solid var(--team); position: relative; }
.dd-chip.on { outline: 2px solid #ffe36b; background: #3a366f; }
.dd-chip.out { opacity: .35; }
.dd-field { flex: 1; min-height: 0; position: relative; overflow: hidden; }
.dd-field canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
.dd-tags { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
.dd-tag { position: absolute; left: 0; top: 0; display: flex; flex-direction: column; align-items: center; gap: 1px; }
.dd-tag span { font-size: 14px; line-height: 1; text-shadow: 0 0 3px #000, 0 0 3px #000; white-space: nowrap; }
.dd-tag u { display: block; width: 30px; height: 6px; border-radius: 3px; background: #000b; overflow: hidden; text-decoration: none; border: 1px solid #000; }
.dd-tag u i { display: block; height: 100%; background: var(--team); }
.dd-pop { position: absolute; left: 0; top: 0; font-size: 20px; font-weight: 900; white-space: nowrap; pointer-events: none; text-shadow: 0 2px 2px #000, 0 0 6px #000; animation: dd-rise 1.1s ease-out forwards; }
@keyframes dd-rise { from { margin-top: 0; opacity: 1; } 70% { opacity: 1; } to { margin-top: -40px; opacity: 0; } }
.dd-toast { position: absolute; left: 62px; right: 62px; top: 8px; display: flex; justify-content: center; pointer-events: none; }
.dd-toast span { background: #0b0a22e6; border: 1px solid #ffe36b88; border-radius: 12px; padding: 6px 12px; font-weight: 800; text-align: center; line-height: 1.3; }
.dd-field button { position: absolute; top: 6px; min-height: 44px !important; background: #0b0a22d9; border: 1px solid #ffffff33; }
.dd-undo { left: 8px; padding: 0 12px; }
.dd-view { right: 8px; width: 48px; font-size: 22px !important; }
.dd-die { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; }
.dd-die > div { background: #100f2bf2; border: 2px solid var(--team); border-radius: 18px; padding: 10px 14px; text-align: center; min-width: 230px; max-width: 92%; box-shadow: 0 10px 30px #000a; }
.dd-dice { display: flex; justify-content: center; gap: 10px; margin: 6px 0; }
.dd-d20 { width: 76px; height: 84px; display: flex; align-items: center; justify-content: center; font-size: 30px; font-weight: 900; color: #24140a;
  background: linear-gradient(150deg, #ffe9a8, #f0a52c 55%, #b8660f); clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%); }
.dd-d20.spin { animation: dd-spin .3s linear infinite; }
.dd-d20.drop { opacity: .35; transform: scale(.8); }
@keyframes dd-spin { to { transform: rotate(360deg); } }
.dd-die b { display: block; font-size: 24px; font-weight: 900; }
.dd-die small { display: block; font-size: 14px; opacity: .85; line-height: 1.35; }
.dd-good { color: #7dffa8; }
.dd-bad { color: #ff9b9b; }
.dd-gold { color: #ffe36b; }

.dd-bottom { flex: none; padding: 4px 6px 6px; background: #1b193f; border-top: 3px solid var(--team, #2a2850); display: flex; flex-direction: column; gap: 4px; height: 158px; }
.dd-info { flex: 1; min-height: 0; overflow-y: auto; touch-action: pan-y !important; display: flex; flex-direction: column; justify-content: safe center; line-height: 1.25; text-align: center; font-weight: 700; }
.dd-acts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 5px; }
.dd-acts.four { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.dd-acts button { padding: 2px; height: 50px; overflow: hidden; display: flex; flex-direction: column; align-items: center; justify-content: center; background: #312e66; }
.dd-acts button { font-size: 14px; }
.dd-acts small { font-size: 14px; font-weight: 600; opacity: .7; white-space: nowrap; }
.dd-acts button.on { background: #6b4fd0; outline: 2px solid #ffe36b; }
.dd-acts .dd-end { background: #2a7d57; }
.dd-confirm button { min-height: 48px; }
.dd-confirm { flex: none; }
.dd-odds { font-size: 20px; font-weight: 900; }
.dd-confirm { display: grid; grid-template-columns: 1fr 2fr; gap: 6px; }

.dd-modal { position: absolute; inset: 0; z-index: 3; background: #090818e8; display: flex; flex-direction: column; justify-content: safe center; }
.dd-modal .dd-scroll { flex: 0 1 auto; }
.dd-card { display: flex; gap: 10px; align-items: center; text-align: left; padding: 10px 12px; min-height: 72px !important; }
.dd-card i { font-style: normal; font-size: 32px; flex: none; }
.dd-card small { display: block; font-size: 14px; font-weight: 600; opacity: .8; }
.dd-list { list-style: none; display: flex; flex-direction: column; gap: 6px; line-height: 1.3; }
@media (prefers-reduced-motion: reduce) { .dd-pop { animation-name: dd-fade; } .dd-d20.spin { animation: none; } }
@keyframes dd-fade { 70% { opacity: 1; } to { opacity: 0; } }
@media (max-height: 700px) { .dd h2 { font-size: 23px; } .dd-col { gap: 8px; } }
`;
