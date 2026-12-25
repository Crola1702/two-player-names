// Liar's Dice for two phones. Every hand each phone promises (hashes) a random seed before it
// learns the other's public nonce, so nobody can see, pick or change dice.
import { twoPhoneGame } from '../duo.js';
import { sfx } from '../engine.js';
import { commitment, isHex, queue, randomHex, sha256, turnClock } from './seabattle.js';

export const DICE = 5;
const BID_TIME = 30;
const NEXT_TIME = 20;

// ---------- rules ----------
/** Faces 2 to 6 (ones are wild), at most every die on the table, always above the last bid. */
export function legalBid(q, f, total, bid = null) {
  return Number.isInteger(q) && Number.isInteger(f) && q >= 1 && q <= total && f >= 2 && f <= 6
    && (!bid || q > bid.q || (q === bid.q && f > bid.f));
}

/** The smallest legal bid, or null when only "Liar!" is left. */
export function lowestBid(total, bid = null) {
  if (!bid) return { q: 1, f: 2 };
  if (bid.f < 6) return { q: bid.q, f: bid.f + 1 };
  return bid.q < total ? { q: bid.q + 1, f: 2 } : null;
}

export const matches = (die, face) => die === face || die === 1;

/** A call against `bid`: the bid stands if enough dice match, and the wrong side loses a die. */
export function challenge(hands, bid) {
  const count = hands.flat().filter((d) => matches(d, bid.f)).length;
  return { count, loser: count >= bid.q ? 1 - bid.by : bid.by };
}

/** `n` fair dice from a secret seed and the other phone's nonce. */
export async function roll(seed, nonce, n) {
  const hash = await sha256(`${seed}|${nonce}`);
  const bytes = hash.match(/../g).map((h) => parseInt(h, 16)).filter((b) => b < 252);
  return bytes.slice(0, n).map((b) => (b % 6) + 1);
}

/**
 * One phone's side of a match. Messages carry the hand number g: commit {h}, nonce {v},
 * bid {q, f}, call {s, salt}, reveal {s, salt}, done {}.
 */
export function diceClient({ mine, round, send, end, changed = () => {} }) {
  const rival = 1 - mine;
  const s = {
    phase: 'roll', hand: 0, counts: [DICE, DICE], turn: (round - 1) % 2,
    dice: [], bid: null, bids: 0, result: null, done: [false, false],
  };
  let secret = null; // { seed, salt, myNonce, hash, nonce }: this hand
  let early = null; // the rival's promise for the next hand, sent while we still look at this one
  const q = queue(changed);
  const total = () => s.counts[0] + s.counts[1];
  const post = (m) => send({ ...m, g: s.hand });

  async function deal() {
    if (s.phase !== 'roll' || !secret.hash || !secret.nonce || s.dice.length) return;
    s.dice = await roll(secret.seed, secret.nonce, s.counts[mine]);
    s.phase = 'bid';
  }
  const promise = async (hash) => {
    secret.hash = hash;
    post({ t: 'dice-nonce', v: secret.myNonce });
    await deal();
  };

  /** Starts the next hand. */
  function start() {
    s.hand++;
    Object.assign(s, { phase: 'roll', dice: [], bid: null, bids: 0, result: null });
    secret = { seed: randomHex(), salt: randomHex(), myNonce: randomHex(), hash: null, nonce: null };
    const now = secret;
    q.run(async () => {
      post({ t: 'dice-commit', h: await commitment(now.seed, now.salt) });
      if (early) await promise(early);
      early = null;
    });
  }

  function bid(n, f) {
    if (s.phase !== 'bid' || s.turn !== mine || !legalBid(n, f, total(), s.bid)) return false;
    s.bid = { q: n, f, by: mine };
    s.bids++;
    s.turn = rival;
    post({ t: 'dice-bid', q: n, f });
    changed();
    return true;
  }

  function call() {
    if (s.phase !== 'bid' || s.turn !== mine || !s.bid) return false;
    s.phase = 'call';
    post({ t: 'dice-call', s: secret.seed, salt: secret.salt });
    changed();
    return true;
  }

  async function reveal(m, caller) {
    if (!isHex(m.s, 32) || !isHex(m.salt, 32)) return false;
    if (await commitment(m.s, m.salt) !== secret.hash) {
      end(mine, 'The rival\'s dice do not match its promise.');
      return false;
    }
    const theirs = await roll(m.s, secret.myNonce, s.counts[rival]);
    const hands = mine ? [theirs, s.dice] : [s.dice, theirs];
    const { count, loser } = challenge(hands, s.bid);
    s.result = { hands, count, loser, caller, bid: s.bid };
    s.counts[loser]--;
    s.turn = loser;
    s.phase = 'show';
    s.done = [false, false];
    return true;
  }

  const winner = () => (s.counts[0] ? 0 : 1);
  const finish = () => { if (!mine && s.done[0] && s.done[1]) end(winner(), 'The last die is gone.'); };

  /** After the reveal: the next hand, or the end of the match. */
  function next() {
    if (s.phase !== 'show' || s.done[mine]) return;
    if (s.counts[0] && s.counts[1]) start();
    else {
      s.done[mine] = true;
      post({ t: 'dice-done' });
      finish();
    }
    changed();
  }

  async function handle(m) {
    if (m.t === 'dice-commit') {
      if (!isHex(m.h, 64)) return;
      if (m.g === s.hand && s.phase === 'roll' && !secret.hash) await promise(m.h);
      else if (m.g === s.hand + 1 && s.phase === 'show' && s.counts[0] && s.counts[1]) early ||= m.h;
      return;
    }
    if (m.g !== s.hand) return;
    if (m.t === 'dice-nonce') {
      if (s.phase === 'roll' && !secret.nonce && isHex(m.v, 32)) { secret.nonce = m.v; await deal(); }
    } else if (m.t === 'dice-bid') {
      if (s.phase !== 'bid' || s.turn !== rival || !legalBid(m.q, m.f, total(), s.bid)) return;
      s.bid = { q: m.q, f: m.f, by: rival };
      s.bids++;
      s.turn = mine;
    } else if (m.t === 'dice-call') {
      if (s.phase !== 'bid' || s.turn !== rival || !s.bid) return;
      const answer = { t: 'dice-reveal', s: secret.seed, salt: secret.salt };
      if (isHex(m.s, 32) && isHex(m.salt, 32)) post(answer);
      await reveal(m, rival);
    } else if (m.t === 'dice-reveal') {
      if (s.phase === 'call') await reveal(m, mine);
    } else if (m.t === 'dice-done') {
      if (s.phase !== 'show' || (s.counts[0] && s.counts[1]) || s.done[rival]) return;
      s.done[rival] = true;
      finish();
    }
  }

  /** The move made when time runs out: the smallest opening bid, later "Liar!". */
  function auto() {
    if (s.phase === 'show') next();
    else if (s.bid) call();
    else bid(1, 2);
  }

  start();
  return { state: s, total, bid, call, next, auto, message: (m) => q.run(() => handle(m)), idle: q.idle };
}

// ---------- screen ----------
const PIPS = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];
/** A die as SVG; 0 is a hidden one. */
function die(v, cls = '') {
  const pips = v ? PIPS[v].map((p) => `<circle cx="${9 + (p % 3) * 11}" cy="${9 + Math.floor(p / 3) * 11}" r="4"/>`).join('')
    : '<text x="20" y="28" text-anchor="middle">?</text>';
  return `<svg class="ld-die ${cls}${v ? '' : ' hidden'}" viewBox="0 0 40 40" role="img" aria-label="${v ? `die ${v}` : 'hidden die'}"><rect x="1" y="1" width="38" height="38" rx="8"/>${pips}</svg>`;
}

const CSS = `
.ld { height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: space-evenly; gap: 6px; padding: 8px; font-size: 14px; text-align: center; }
.ld { --own: var(--blue); --foe: var(--red); }
.ld.guest { --own: var(--red); --foe: var(--blue); }
.ld-status { font-size: 18px; font-weight: 900; min-height: 24px; }
.ld-hand { width: 100%; max-width: 360px; border: 2px solid var(--foe); border-radius: 12px; padding: 6px; }
.ld-hand.own { border-color: var(--own); }
.ld-hand h3 { font-size: 14px; margin-bottom: 4px; }
.ld-row { display: flex; justify-content: center; gap: 8px; min-height: 48px; }
.ld-die { width: 48px; height: 48px; flex: none; }
.ld-die rect { fill: #fff; stroke: #0006; }
.ld-die circle { fill: #14152b; }
.ld-die.hidden rect { fill: var(--foe); }
.ld-die text { fill: #fff; font-size: 24px; font-weight: 900; }
.ld-die.match rect { fill: #ffe36b; stroke: #fff; stroke-width: 3; }
.ld-die.dim { opacity: .4; }
.ld-bid { font-size: 18px; font-weight: 900; line-height: 1.5; min-height: 80px; display: flex; flex-direction: column; justify-content: center; align-items: center; }
.ld-bid .ld-die { width: 34px; height: 34px; vertical-align: middle; }
.ld-bid small { font-size: 14px; font-weight: 600; opacity: .8; }
.ld-pick { width: 100%; max-width: 360px; display: flex; flex-direction: column; gap: 8px; }
.ld-pick button { min-height: 48px; font-size: 18px; font-weight: 900; }
.ld-pick button:disabled { opacity: .3; }
.ld-qty { display: flex; align-items: center; gap: 8px; }
.ld-qty button { width: 72px; font-size: 26px; }
.ld-qty b { flex: 1; font-size: 18px; }
.ld-faces { display: flex; justify-content: space-between; gap: 6px; }
.ld-faces button { flex: 1; min-width: 0; min-height: 56px; display: grid; place-items: center; border: 3px solid transparent; }
.ld-faces button[aria-pressed="true"] { border-color: #ffe36b; background: #34376a; }
.ld-faces .ld-die { width: 40px; height: 40px; }
.ld-go { display: flex; gap: 8px; }
.ld-go button { flex: 1; }
.ld-go [data-act="bid"], .ld-next { background: #2fbf71; }
.ld-go [data-act="call"] { border: 3px solid #ffe36b; }
`;

function create(api) {
  const { el, mine } = api;
  el.innerHTML = `<div class="ld ${mine ? 'guest' : 'host'}">
    <p class="ld-status" role="status"></p>
    <section class="ld-hand"><h3></h3><div class="ld-row"></div></section>
    <div class="ld-bid" aria-live="polite"></div>
    <section class="ld-hand own"><h3></h3><div class="ld-row"></div></section>
    <div class="ld-pick">
      <div class="ld-qty"><button data-act="less" aria-label="Fewer dice">−</button><b></b><button data-act="more" aria-label="More dice">+</button></div>
      <div class="ld-faces">${[2, 3, 4, 5, 6].map((f) => `<button data-face="${f}" aria-label="Face ${f}">${die(f)}</button>`).join('')}</div>
      <div class="ld-go"><button data-act="call">Liar!</button><button data-act="bid"></button></div>
    </div>
    <div class="ld-pick"><button class="ld-next" data-act="next"></button></div></div>`;
  const root = el.firstChild;
  const [status, theirs, banner, ours, picker, after] = root.children;
  let want = { q: 1, f: 2 };
  let time = '';
  let clock = null;
  let heard = '';
  const client = diceClient({ mine, round: api.round, send: api.send, end: api.end, changed: () => { render(); clock?.sync(); } });
  const s = client.state;

  const shape = (p) => (p ? '■' : '●');
  const dice = (n) => `${n} ${n === 1 ? 'die' : 'dice'}`;
  const hand = (box, label, values, face, hidden = 0) => {
    box.firstElementChild.textContent = label;
    box.lastElementChild.innerHTML = hidden ? die(0).repeat(hidden)
      : values.map((v) => die(v, face ? (matches(v, face) ? 'match' : 'dim') : '')).join('');
  };

  function render() {
    const r = s.result;
    const show = s.phase === 'show';
    const myTurn = s.phase === 'bid' && s.turn === mine;
    const all = client.total();
    hand(theirs, `Rival ${shape(1 - mine)} ${dice(r ? r.hands[1 - mine].length : s.counts[1 - mine])}`, r?.hands[1 - mine], r?.bid.f, r ? 0 : s.counts[1 - mine]);
    hand(ours, `You ${shape(mine)} ${dice(r ? r.hands[mine].length : s.counts[mine])} (ones are wild)`, r ? r.hands[mine] : s.dice, r?.bid.f);
    picker.hidden = !myTurn;
    after.hidden = !show;
    if (show) {
      const lost = r.loser === mine;
      status.textContent = `${r.caller === mine ? 'You' : 'Rival'} called Liar!`;
      banner.innerHTML = `<p>Bid ${r.bid.q} × ${die(r.bid.f)} found ${r.count}</p><p>${r.count >= r.bid.q ? 'The bid was true.' : 'It was a bluff!'} ${lost ? 'You lose' : 'Rival loses'} a die.</p>`;
      const button = after.firstElementChild;
      button.textContent = s.done[mine] ? 'Waiting...' : `${s.counts[0] && s.counts[1] ? 'Next hand' : 'Continue'} ${time}`;
      button.disabled = s.done[mine];
    } else {
      status.textContent = myTurn ? `Your turn ${time}` : { roll: 'Rolling...', call: 'Liar! Revealing...', bid: 'Rival is thinking...' }[s.phase];
      banner.innerHTML = s.bid
        ? `<p>${s.bid.by === mine ? 'You bid' : 'Rival bids'} ${s.bid.q} × ${die(s.bid.f)}</p><small>at least ${s.bid.q} of the ${all} dice show ${s.bid.f} or 1</small>`
        : `<p>No bid yet</p><small>${all} dice on the table</small>`;
    }
    if (myTurn) {
      const low = lowestBid(all, s.bid);
      // Keep the picker on a legal bid.
      if (low && !legalBid(want.q, want.f, all, s.bid)) {
        want = legalBid(low.q, want.f, all, s.bid) ? { q: low.q, f: want.f } : { ...low };
      }
      const [less, qty, more] = picker.firstElementChild.children;
      qty.textContent = low ? dice(want.q) : 'Highest bid reached';
      less.disabled = !low || want.q <= low.q;
      more.disabled = !low || want.q >= all;
      for (const b of picker.querySelectorAll('[data-face]')) {
        const f = Number(b.dataset.face);
        b.disabled = !low || !legalBid(want.q, f, all, s.bid);
        b.setAttribute('aria-pressed', Boolean(low) && want.f === f);
      }
      const [liar, place] = picker.lastElementChild.children;
      liar.disabled = !s.bid;
      place.disabled = !low;
      place.textContent = low ? `Bid ${want.q} × ${want.f}` : 'No higher bid';
    }
    const event = `${s.hand}:${s.bids}:${s.phase}`;
    if (event !== heard) {
      heard = event;
      if (show) sfx(r.loser === mine ? 'bad' : 'good');
      else if (myTurn) sfx('tap');
    }
  }

  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    const { act, face } = b.dataset;
    if (face) want.f = Number(face);
    else if (act === 'less') want.q--;
    else if (act === 'more') want.q++;
    else if (act === 'bid') client.bid(want.q, want.f);
    else if (act === 'call') client.call();
    else client.next();
    sfx('tap');
    render();
  });

  clock = turnClock(() => {
    if (s.phase === 'bid' && s.turn === mine) return [`bid${s.hand}.${s.bids}`, BID_TIME, client.auto];
    if (s.phase === 'show' && !s.done[mine]) return [`show${s.hand}`, NEXT_TIME, client.auto];
    return null;
  }, (t) => { if (t !== time) { time = t; render(); } });
  render();
  clock.sync();

  return { message: client.message, freeze: clock.freeze, destroy: clock.destroy };
}

export default twoPhoneGame({
  id: 'liarsdice',
  name: 'Liar\'s Dice',
  icon: '🎲',
  rule: 'Bid on the dice both of you hide, or call your rival a liar.',
  control: 'Pick how many and which face, then Bid or Liar!',
  help: [
    'You each roll 5 hidden dice. A bid claims that many dice on the table show a face.',
    'Ones are wild: they count as any face. You bid on faces 2 to 6 only.',
    'Raise with more dice, or the same number of a higher face, up to all the dice.',
    'Call Liar! to reveal. If the bid is true the caller loses a die, else the bidder.',
    'The loser starts the next hand with new dice. Lose your last die and you lose.',
    'After 30 seconds the game bids one 2 for you, or calls Liar! if there is a bid.',
  ],
}, { version: 1, css: CSS, create });
