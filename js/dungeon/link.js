// The match both screens play from: actions are applied here, and two phones share them.
// The host orders every action and alone runs the foes; the guest asks, then applies what the host sends.
// No DOM and no timers. Everything received is untrusted.
//
//   session   { kind: 'dungeon', run } or { kind: 'duel', duel: { code, theme, state } }, plus `undo`
//   peer      without `send` it is a single phone playing both players
import { ABILITIES, CLASSES, H, W } from './data.js';
import { randomCode, readCode } from './gen.js';
import { active, step } from './rules.js';
import { choose, newDuel, newRun, parseDuel, parseSave, SAVE_KEY, settle } from './run.js';

/** Bump when rules, dungeons or messages change, so that different versions refuse to pair. */
export const VERSION = 1;
export const LINKED_SAVE_KEY = `${SAVE_KEY}-linked`;
const CHUNK = 1500; // even fully escaped, a chunk stays under the link's message limit
const MAX_CHUNKS = 64;
export const PICKS = {
  dungeon: [['bulwark', 'lampkeeper'], ['prowler', 'sparkwright']],
  duel: [['bulwark', 'prowler', 'lampkeeper'], ['bulwark', 'sparkwright', 'lampkeeper']],
};

export const stateOf = (session) => (session.kind === 'duel' ? session.duel.state : session.run.battle);
export const isOver = (session) => (session.kind === 'duel' ? !!session.duel.state.over : ['won', 'lost'].includes(session.run.phase));
export const classesOf = (session) => {
  const heroes = session.kind === 'duel' ? session.duel.state.units.map((u) => ({ owner: u.owner, cls: u.type })) : session.run.heroes;
  return [0, 1].map((p) => heroes.filter((h) => h.owner === p).map((h) => h.cls));
};

const int = (v, max) => Number.isInteger(v) && v >= 0 && v < max;

/** A well formed copy of an action, or null. */
export function clean(a) {
  if (!a || typeof a !== 'object') return null;
  if (a.t === 'end' || a.t === 'undo') return { t: a.t };
  if (a.t === 'take') return int(a.n, 10) ? { t: a.t, n: a.n } : null;
  if (!int(a.x, W) || !int(a.y, H)) return null;
  if (a.t === 'move') return { t: a.t, x: a.x, y: a.y };
  return a.t === 'use' && typeof a.a === 'string' && Object.hasOwn(ABILITIES, a.a) ? { t: a.t, a: a.a, x: a.x, y: a.y } : null;
}

/** Applies `action` for player `by` (null for the foes). Returns its events, or null if not allowed. */
export function apply(session, by, action) {
  const duel = session.kind === 'duel';
  if (action.t === 'take') {
    const events = !duel && (by === 0 || by === 1) ? choose(session.run, by, action.n) : null;
    if (events) session.undo = [];
    return events;
  }
  const state = stateOf(session);
  if (state.over) return null;
  const u = active(state);
  if (by !== (duel || u.side === 0 ? u.owner : null)) return null;
  let next;
  let events = [];
  if (action.t === 'undo') next = session.undo.pop();
  else {
    const r = step(state, action);
    if (!r) return null;
    next = r.state;
    events = r.events;
    // Only a walk that nothing reacted to can be taken back.
    if (action.t === 'move' && events.every((e) => e.e === 'move')) session.undo.push(state);
    else session.undo = [];
  }
  if (!next) return null;
  if (duel) session.duel.state = next;
  else {
    session.run.battle = next;
    if (next.over) settle(session.run);
  }
  return events;
}

/** FNV-1a of everything both phones must agree on. */
export function hashOf(session) {
  const text = JSON.stringify(session.kind === 'duel' ? session.duel.state : session.run);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

export function packSnapshot(session) {
  const { code, theme, state } = session.duel || {};
  return JSON.stringify({ kind: session.kind, data: session.kind === 'duel' ? { code, theme, state } : session.run });
}

export function parseSnapshot(json) {
  try {
    const { kind, data } = JSON.parse(json);
    const text = JSON.stringify(data);
    if (kind === 'duel') {
      const duel = parseDuel(text);
      return duel && { kind, duel, undo: [] };
    }
    const run = kind === 'dungeon' ? parseSave(text, true) : null;
    return run && { kind, run, undo: [] };
  } catch {
    return null;
  }
}

const goodPicks = (list, kind) => Array.isArray(list) && list.length === PICKS[kind][0].length && list.every((c) => typeof c === 'string' && Object.hasOwn(CLASSES, c));

/**
 * onChange(what): 'queue' an action waits in next(), 'start' the session is new or was replaced,
 * 'party' the setup changed, 'wants' a rematch vote, 'aim' the other player's target.
 */
export function createPeer({ send = null, host = true, me = null, session = null, onChange = () => {} }) {
  let match = 0;
  let count = 0; // actions applied in this match
  let setups = 0;
  let queue = [];
  let parts = null; // snapshot chunks
  let stale = false; // diverged, waiting for the host's state
  if (session) session.undo ||= [];
  const peer = {
    host,
    linked: !!send,
    me: send ? me ?? (host ? 0 : 1) : null,
    session,
    party: null, // { s, kind, code, picks: [blue, red], ready: [blue, red] }, kind null while choosing
    wants: [null, null], // mine, theirs: 'same' or 'new'
    aim: null,
    pending: false, // the guest waits for its own action to come back

    next: () => queue.shift() || null,

    submit(action) {
      const s = peer.session;
      if (!host) {
        if (peer.pending || stale) return false;
        peer.pending = true;
        send({ t: 'dd-do', m: match, n: count, k: s.run?.fight, h: hashOf(s), a: action });
        return true;
      }
      if (peer.linked) return commit(peer.me, action);
      return commit(action.t === 'take' ? Number(s.run.picked[0]) : active(stateOf(s)).owner, action);
    },
    foe: (action) => host && commit(null, action),

    // ----- host -----
    start(next) {
      next.undo = [];
      peer.session = next;
      match++;
      count = 0;
      reset();
      snapshot();
      onChange('start');
    },
    setup(kind, code = randomCode(), picks = PICKS[kind]) {
      peer.session = null;
      reset();
      const keep = kind && picks?.every((list) => goodPicks(list, kind)) ? picks : PICKS[kind];
      peer.party = kind ? { s: ++setups, kind, code, picks: keep.map((l) => [...l]), ready: [false, false] } : { s: ++setups, kind: null };
      share();
      onChange('party');
    },

    // ----- both -----
    /** This phone's heroes and whether it is ready. */
    pick(classes, ready) {
      const p = peer.party;
      if (!p?.kind || !goodPicks(classes, p.kind)) return;
      p.picks[peer.me] = [...classes];
      p.ready[peer.me] = !!ready;
      if (host) share();
      else send({ t: 'dd-party', s: p.s, picks: p.picks[peer.me], ready: !!ready });
      if (!begin()) onChange('party');
    },
    want(what) {
      peer.wants[0] = what;
      send({ t: 'dd-again', m: match, w: what });
      if (!agreed()) onChange('wants');
    },
    point(at) {
      send?.({ t: 'dd-aim', m: match, x: at?.x, y: at?.y });
    },

    receive(m) {
      if (m.t === 'dd-again') {
        if (peer.session && m.m === match && (m.w === 'same' || m.w === 'new')) {
          peer.wants[1] = m.w;
          if (!agreed()) onChange('wants');
        }
      } else if (m.t === 'dd-aim') {
        if (peer.session && m.m === match) {
          peer.aim = int(m.x, W) && int(m.y, H) ? { x: m.x, y: m.y } : null;
          onChange('aim');
        }
      } else if (host) fromGuest(m);
      else fromHost(m);
    },
  };

  function reset() {
    queue = [];
    peer.party = null;
    peer.wants = [null, null];
    peer.aim = null;
    peer.pending = false;
    stale = false;
  }

  function commit(by, a) {
    const action = clean(a);
    const events = action && apply(peer.session, by, action);
    if (!events) return false;
    count++;
    peer.aim = null;
    queue.push({ by, action, state: stateOf(peer.session), events });
    send?.({ t: 'dd-act', m: match, n: count, by, a: action, h: hashOf(peer.session) });
    onChange('queue');
    return true;
  }

  /** The whole match, in pieces. Undo history is not sent, so both sides forget it. */
  function snapshot() {
    if (!send) return;
    const text = packSnapshot(peer.session);
    const of = Math.ceil(text.length / CHUNK);
    for (let i = 0; i < of; i++) send({ t: 'dd-snap', m: match, n: count, p: peer.me, i, of, d: text.slice(i * CHUNK, (i + 1) * CHUNK) });
  }
  function resend() {
    peer.session.undo = [];
    snapshot();
  }

  function share() {
    const p = peer.party;
    send({ t: 'dd-party', p: peer.me, s: p.s, kind: p.kind, code: p.code, picks: p.picks, ready: p.ready });
  }
  /** Both ready: the host builds the match. */
  function begin() {
    const p = peer.party;
    if (!host || !p?.ready?.every(Boolean)) return false;
    peer.start(p.kind === 'duel' ? { kind: p.kind, duel: newDuel(p.code, p.picks) } : { kind: p.kind, run: newRun(p.code, p.picks) });
    return true;
  }
  function agreed() {
    const [mine, theirs] = peer.wants;
    const s = peer.session;
    if (!host || !mine || mine !== theirs || !isOver(s)) return false;
    if (mine === 'new') peer.setup(s.kind, randomCode(), classesOf(s));
    else if (s.kind === 'duel') peer.start({ kind: s.kind, duel: newDuel(s.duel.code, classesOf(s), randomCode()) });
    else peer.start({ kind: s.kind, run: newRun(s.run.code, classesOf(s)) });
    return true;
  }

  function fromGuest(m) {
    if (m.t === 'dd-party') {
      const p = peer.party;
      if (!p?.kind || m.s !== p.s || !goodPicks(m.picks, p.kind) || typeof m.ready !== 'boolean') return;
      p.picks[1 - peer.me] = [...m.picks];
      p.ready[1 - peer.me] = m.ready;
      share();
      if (!begin()) onChange('party');
    } else if (m.t === 'dd-sync') {
      if (peer.session && m.m === match) resend();
    } else if (m.t === 'dd-do') {
      const s = peer.session;
      const a = clean(m.a);
      if (!s || !a || m.m !== match) return;
      // Both players may pick a reward at once, so a pick may be one action behind.
      if (a.t === 'take' ? m.k !== s.run?.fight : m.n !== count) return;
      if (m.n === count && m.h !== hashOf(s)) resend();
      else if (!commit(1 - peer.me, a)) send({ t: 'dd-no', m: match });
    }
  }

  function fromHost(m) {
    if (m.t === 'dd-party') {
      const kind = m.kind;
      if (!int(m.s, 1e9) || (m.p !== 0 && m.p !== 1)) return;
      if (kind !== null && !((kind === 'dungeon' || kind === 'duel') && readCode(String(m.code)) === m.code
        && [0, 1].every((p) => goodPicks(m.picks?.[p], kind) && typeof m.ready?.[p] === 'boolean'))) return;
      const before = peer.party;
      peer.me = 1 - m.p;
      peer.session = null;
      reset();
      peer.party = kind ? { s: m.s, kind, code: m.code, picks: m.picks.map((l) => [...l]), ready: [!!m.ready[0], !!m.ready[1]] } : { s: m.s, kind };
      // Within one setup this phone's own choice wins over the host's older copy of it.
      if (kind && before?.s === m.s) {
        peer.party.picks[peer.me] = before.picks[peer.me];
        peer.party.ready[peer.me] = before.ready[peer.me];
      }
      onChange('party');
    } else if (m.t === 'dd-snap') {
      const ok = int(m.i, MAX_CHUNKS) && int(m.of, MAX_CHUNKS + 1) && m.i < m.of && int(m.m, 1e9) && int(m.n, 1e9)
        && (m.p === 0 || m.p === 1) && typeof m.d === 'string' && m.d.length <= CHUNK;
      if (!ok) return;
      if (m.i === 0) parts = { m: m.m, n: m.n, of: m.of, d: [] };
      if (!parts || parts.m !== m.m || parts.n !== m.n || parts.of !== m.of || parts.d.length !== m.i) {
        parts = null;
        return;
      }
      parts.d.push(m.d);
      if (parts.d.length < parts.of) return;
      const next = parseSnapshot(parts.d.join(''));
      parts = null;
      if (!next) return;
      reset();
      peer.me = 1 - m.p;
      peer.session = next;
      match = m.m;
      count = m.n;
      onChange('start');
    } else if (m.t === 'dd-no') {
      if (m.m === match) peer.pending = false;
    } else if (m.t === 'dd-act') {
      if (stale || !peer.session || m.m !== match || !int(m.n, 1e9) || m.n <= count) return;
      const action = clean(m.a);
      const by = m.by === 0 || m.by === 1 ? m.by : null;
      const events = m.n === count + 1 && action ? apply(peer.session, by, action) : null;
      if (!events || m.h !== hashOf(peer.session)) {
        stale = true;
        send({ t: 'dd-sync', m: match });
        return;
      }
      count++;
      if (by === peer.me) peer.pending = false;
      peer.aim = null;
      queue.push({ by, action, state: stateOf(peer.session), events });
      onChange('queue');
    }
  }

  return peer;
}
