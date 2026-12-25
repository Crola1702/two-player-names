// Styles for the game screens, injected when the game opens.
export const CSS = `
.dd { flex: 1; min-height: 0; display: flex; flex-direction: column; position: relative; background: radial-gradient(ellipse 130% 60% at 50% 0%, #40285a 0%, #1a1438 48%, #0a0819 100%); font-size: 14px; }
.dd.turned { transform: rotate(180deg); }
.dd button { min-height: 48px; font-size: 15px; font-weight: 800; line-height: 1.15; }
.dd button:disabled { opacity: .38; }
.dd :where(.dd-scroll, .dd-confirm) button { background: linear-gradient(#3b356b, #2b2654); box-shadow: inset 0 1px 0 #ffffff1c, 0 3px 10px #0005; }
.dd .dd-main { background: linear-gradient(#ffc552, #d9861c); color: #24140a; box-shadow: inset 0 1px 0 #fff6, inset 0 -3px 0 #0003, 0 4px 16px #f7a52c38; }
.dd-scroll { flex: 1; min-height: 0; overflow-y: auto; touch-action: pan-y !important; padding: 14px 14px 24px; }
.dd-scroll * { touch-action: pan-y !important; }
.dd-col { display: flex; flex-direction: column; gap: 10px; max-width: 420px; margin: 0 auto; }
.dd h2 { font-size: 27px; font-weight: 900; text-align: center; letter-spacing: .5px; color: #ffedc2; text-shadow: 0 2px 0 #3a1d05, 0 0 22px #ffaa3c66; }
.dd h2.dd-gold { color: #ffe36b; }
.dd h2.dd-bad { color: #ff9b9b; }
.dd h3 { font-size: 15px; font-weight: 900; text-transform: uppercase; letter-spacing: 1px; opacity: .85; }
.dd p { line-height: 1.35; }
.dd-sub { text-align: center; opacity: .8; }
.dd-panel { background: linear-gradient(#2c2452, #1c1839); border-radius: 16px; padding: 12px; display: flex; flex-direction: column; gap: 8px; border: 1px solid #ffc86a33; box-shadow: inset 0 1px 0 #ffffff14, 0 6px 18px #0006; }
.dd-row { display: flex; gap: 8px; }
.dd-row > * { flex: 1; min-width: 0; }
.dd input[type=text] { min-height: 48px; border-radius: 12px; border: 2px solid #ffffff33; background: #0d0b22; color: #fff; font: inherit; font-size: 18px; text-align: center; text-transform: uppercase; letter-spacing: 3px; user-select: text; -webkit-user-select: text; }
.dd .dd-check { display: flex; gap: 10px; align-items: center; min-height: 48px; font-weight: 700; }
.dd-check input { width: 24px; height: 24px; flex: none; }
.dd-error { color: #ff9b9b; text-align: center; font-weight: 700; }
.dd-hero { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 8px 4px; border-bottom: 4px solid var(--team); border-radius: 12px; }
.dd button.dd-hero { background: linear-gradient(#ffffff0a, color-mix(in srgb, var(--team) 26%, #1a1636)); }
.dd-hero i { font-style: normal; font-size: 30px; width: 46px; height: 46px; line-height: 46px; text-align: center; border-radius: 50%; background: radial-gradient(#ffcf7a3d, #0000 70%); }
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
.dd-order { display: flex; gap: 4px; padding: 4px 6px; overflow: hidden; background: linear-gradient(#120f2c, #08071a); flex: none; }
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
.dd-tag.on u { outline: 2px solid #ffe36b; }
.dd-tag.on::before { content: '▼'; color: #ffe36b; font-size: 13px; line-height: 1; margin-bottom: 1px; text-shadow: 0 0 3px #000, 0 0 3px #000, 0 2px 0 #000; }
.dd-pop { position: absolute; left: 0; top: 0; font-size: 20px; font-weight: 900; white-space: nowrap; pointer-events: none; text-shadow: 0 2px 2px #000, 0 0 6px #000; animation: dd-rise 1.1s ease-out forwards; }
@keyframes dd-rise { from { margin-top: 0; opacity: 1; } 70% { opacity: 1; } to { margin-top: -40px; opacity: 0; } }
.dd-toast { position: absolute; left: 62px; right: 62px; top: 8px; display: flex; justify-content: center; pointer-events: none; }
.dd-toast span { background: #0b0a22e6; border: 1px solid #ffe36b88; border-radius: 12px; padding: 6px 12px; font-weight: 800; text-align: center; line-height: 1.3; }
.dd-field button { position: absolute; top: 6px; min-height: 44px !important; background: #0b0a22d9; border: 1px solid #ffffff33; }
.dd-undo { left: 8px; padding: 0 12px; }
.dd-view { right: 8px; width: 48px; font-size: 22px !important; }
.dd-die { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; }
.dd-die > div { background: radial-gradient(ellipse at 50% 30%, #35285af7, #0f0c26f7 75%); border: 2px solid var(--team); border-radius: 18px; padding: 10px 14px; text-align: center; min-width: 230px; max-width: 92%; box-shadow: 0 10px 30px #000a, inset 0 0 0 1px #ffc86a40; animation: dd-in .16s ease-out; }
@keyframes dd-in { from { transform: scale(.88); opacity: 0; } }
.dd-dice { display: flex; justify-content: center; gap: 10px; margin: 6px 0; }
.dd-d20 { position: relative; isolation: isolate; width: 76px; height: 84px; display: flex; align-items: center; justify-content: center; font-size: 30px; font-weight: 900; color: #24140a; text-shadow: 0 1px 0 #fff8;
  background: linear-gradient(150deg, #ffe9a8, #f0a52c 55%, #b8660f); clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%); }
/* The facets of a twenty sided die, seen face on. */
.dd-d20::before, .dd-d20::after { content: ''; position: absolute; inset: 0; z-index: -1; clip-path: polygon(50% 8%, 90% 73%, 10% 73%); background: linear-gradient(#fff3c8, #f7b840); }
.dd-d20::before { clip-path: polygon(0 25%, 50% 8%, 10% 73%, 100% 75%, 90% 73%, 50% 8%, 100% 25%, 100% 75%, 50% 100%, 0 75%); background: #7a3c0035; }
.dd-d20.land { animation: dd-land .32s cubic-bezier(.2, 1.6, .4, 1); }
.dd-d20.crit { background: linear-gradient(150deg, #fffbe0, #ffd83d 55%, #e08a10); }
.dd-d20.miss { background: linear-gradient(150deg, #e4dcf0, #9a8fb4 55%, #5e5478); }
.dd-d20.miss::after { background: linear-gradient(#f2eefa, #b4aacb); }
.dd-dice.glow { filter: drop-shadow(0 0 10px #ffd83d); }
@keyframes dd-land { from { transform: scale(1.35) rotate(-24deg); } }
.dd-d20.spin { animation: dd-spin .3s linear infinite; }
.dd-d20.drop { opacity: .35; transform: scale(.8); }
@keyframes dd-spin { to { transform: rotate(360deg); } }
.dd-die b { display: block; font-size: 24px; font-weight: 900; }
.dd-die small { display: block; font-size: 14px; opacity: .85; line-height: 1.35; }
.dd-good { color: #7dffa8; }
.dd-bad { color: #ff9b9b; }
.dd-gold { color: #ffe36b; }

.dd-bottom { flex: none; padding: 4px 6px 6px; background: linear-gradient(#251f49, #120f2a); border-top: 3px solid var(--team, #2a2850); display: flex; flex-direction: column; gap: 4px; height: 158px; }
.dd-info { flex: 1; min-height: 0; overflow-y: auto; touch-action: pan-y !important; display: flex; flex-direction: column; justify-content: safe center; line-height: 1.25; text-align: center; font-weight: 700; }
.dd-acts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 5px; }
.dd-acts.four { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.dd-acts button { padding: 2px; height: 50px; overflow: hidden; display: flex; flex-direction: column; align-items: center; justify-content: center; background: linear-gradient(#3f3778, #2a2558); box-shadow: inset 0 1px 0 #ffffff1f; }
.dd-acts button { font-size: 14px; }
.dd-acts small { font-size: 14px; font-weight: 600; opacity: .7; white-space: nowrap; }
.dd-acts button.on { background: linear-gradient(#8265ea, #5a3fbc); outline: 2px solid #ffe36b; }
.dd-acts .dd-end { background: linear-gradient(#33946a, #226547); }
.dd-confirm button { min-height: 48px; }
.dd-confirm { flex: none; }
.dd-odds { font-size: 20px; font-weight: 900; }
.dd-confirm { display: grid; grid-template-columns: 1fr 2fr; gap: 6px; }

.dd-modal { position: absolute; inset: 0; z-index: 3; background: radial-gradient(ellipse 110% 70% at 50% 25%, #3a2250ee, #120d28ef 55%, #05040ff5); display: flex; flex-direction: column; justify-content: safe center; }
.dd-modal .dd-scroll { flex: 0 1 auto; }
.dd-card { display: flex; gap: 12px; align-items: center; text-align: left; padding: 10px 12px; min-height: 72px !important; border: 1px solid #ffc86a47; border-radius: 14px; }
.dd button.dd-card { background: linear-gradient(120deg, #3a2c58, #1d1839 70%); box-shadow: inset 0 1px 0 #ffffff14, 0 6px 16px #0007; }
.dd-card i { font-style: normal; font-size: 30px; flex: none; width: 52px; height: 52px; display: flex; align-items: center; justify-content: center; border-radius: 50%; background: radial-gradient(#ffcf7a4d, #00000059 72%); border: 1px solid #ffc86a66; }
.dd-card small { display: block; font-size: 14px; font-weight: 600; opacity: .8; }
.dd-list { list-style: none; display: flex; flex-direction: column; gap: 6px; line-height: 1.3; }
@media (prefers-reduced-motion: reduce) { .dd-pop { animation-name: dd-fade; } .dd-d20.spin, .dd-d20.land, .dd-die > div { animation: none; } }
@keyframes dd-fade { 70% { opacity: 1; } to { opacity: 0; } }
@media (max-height: 700px) { .dd h2 { font-size: 23px; } .dd-col { gap: 8px; } }
`;
