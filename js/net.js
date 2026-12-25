// Two phones, no server: WebRTC data channels paired by exchanging two short codes (QR or text).
// Same wifi or hotspot only, since no STUN or TURN server is used.
//
//   const link = await pair(root, { app: 'bunker', version: 1, signal });  // null if cancelled
//   link.role            'host' or 'guest'
//   link.send(msg)       reliable and ordered; link.send(msg, true) for droppable realtime data
//   link.on('message', (msg) => ...)   msg is a parsed object with a string `t`: still untrusted
//   link.on('close', (reason) => ...)  'left' (they quit), 'lost' (silence), 'local'
//   link.quiet()         ms since the last packet, to show "waiting"
//   link.close()

const PREFIX = '2P1';
const MAX_CODE = 600;
export const MAX_MESSAGE = 4096;
const LOST_AFTER = 10000;

const RE = {
  app: /^[a-z0-9]{1,12}$/,
  version: /^[1-9]\d{0,3}$/,
  ufrag: /^[A-Za-z0-9+/]{4,64}$/,
  pwd: /^[A-Za-z0-9+/]{22,64}$/,
  fp: /^[A-Za-z0-9+/]{43}$/,
  port: /^[1-9]\d{0,4}$/,
  v4: /^((25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(25[0-5]|2[0-4]\d|1?\d?\d)$/,
  v6: /^(?=.*:.*:)[0-9a-fA-F:]{2,39}$/,
  mdns: /^[0-9a-zA-Z-]{1,63}\.local$/,
};
const isHost = (h) => RE.v4.test(h) || RE.v6.test(h) || RE.mdns.test(h);
/** Loopback, unspecified and IPv6 link-local addresses cannot reach another phone. */
const useless = (h) => /^(127\.|0\.|169\.254\.)/.test(h) || /^(::1?$|fe80:)/i.test(h);

const toBase64 = (hex) => btoa(String.fromCharCode(...hex.split(':').map((h) => parseInt(h, 16)))).replace(/=+$/, '');
const fromBase64 = (b) => [...atob(b)].map((c) => c.charCodeAt(0).toString(16).padStart(2, '0').toUpperCase()).join(':');

/** Keeps only what the other side needs to rebuild the session description. */
export function pack(sdp, { type, app, version }) {
  const get = (re) => sdp.match(re)?.[1]?.trim();
  const found = [...sdp.matchAll(/^a=candidate:\S+ 1 udp \d+ (\S+) (\d+) typ host/gim)]
    .map(([, host, port]) => [host, port])
    .filter(([host]) => isHost(host) && !useless(host));
  // IPv4 and .local first: they work on more home networks than IPv6.
  const rank = ([host]) => (RE.v6.test(host) ? 1 : 0);
  const unique = [...new Map(found.map((c) => [c.join('~'), c])).values()].sort((a, b) => rank(a) - rank(b)).slice(0, 4);
  if (!unique.length) throw new Error('no-network');
  return [PREFIX, type === 'offer' ? 'O' : 'A', app, version, get(/a=ice-ufrag:(.*)/), get(/a=ice-pwd:(.*)/),
    toBase64(get(/a=fingerprint:sha-256 (.*)/i)), unique.map((c) => c.join('~')).join(',')].join('|');
}

/** Strict: nothing from a scanned or pasted text reaches the SDP or the page unless it matches. */
export function unpack(code) {
  const fail = () => { throw new Error('bad-code'); };
  if (typeof code !== 'string' || code.length > MAX_CODE) fail();
  const parts = code.trim().split('|');
  if (parts.length !== 8 || parts[0] !== PREFIX || !/^[OA]$/.test(parts[1])) fail();
  const [, kind, app, version, ufrag, pwd, fp, list] = parts;
  for (const [re, v] of [[RE.app, app], [RE.version, version], [RE.ufrag, ufrag], [RE.pwd, pwd], [RE.fp, fp]]) if (!re.test(v)) fail();
  const candidates = list.split(',');
  if (candidates.length > 6) fail();
  const parsed = candidates.map((c) => {
    const [host, port, extra] = c.split('~');
    if (extra !== undefined || !isHost(host) || !RE.port.test(port || '') || Number(port) > 65535) fail();
    return [host, Number(port)];
  });
  const type = kind === 'O' ? 'offer' : 'answer';
  const sdp = ['v=0', 'o=- 1 2 IN IP4 127.0.0.1', 's=-', 't=0 0', 'a=group:BUNDLE 0',
    'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 0.0.0.0', 'a=mid:0',
    `a=ice-ufrag:${ufrag}`, `a=ice-pwd:${pwd}`, `a=fingerprint:sha-256 ${fromBase64(fp)}`,
    `a=setup:${type === 'offer' ? 'actpass' : 'active'}`, 'a=sctp-port:5000', 'a=max-message-size:262144',
    ...parsed.map(([host, port], i) => `a=candidate:${i + 1} 1 udp ${2113937151 - i} ${host} ${port} typ host`), ''].join('\r\n');
  return { type, app, version: Number(version), sdp };
}

/** Throws 'other-game', 'version' or 'wrong-step' when a valid code is not the one expected here. */
export function expect(code, { type, app, version }) {
  const got = unpack(code);
  if (got.app !== app) throw new Error('other-game');
  if (got.version !== version) throw new Error('version');
  if (got.type !== type) throw new Error('wrong-step');
  return got;
}

/** Which networks a valid code offers, without full addresses: tells different wifis from blocked ones. */
export function networks(code) {
  const kinds = code.split('|')[7].split(',').map((c) => c.split('~')[0])
    .map((h) => (RE.v4.test(h) ? h.replace(/\d+$/, 'x') : RE.v6.test(h) ? 'IPv6' : 'hidden address'));
  return [...new Set(kinds)].join(', ');
}

export function parseMessage(data) {
  if (typeof data !== 'string' || data.length > MAX_MESSAGE) return null;
  try {
    const m = JSON.parse(data);
    return m && typeof m === 'object' && typeof m.t === 'string' ? m : null;
  } catch { return null; }
}

function gathered(pc) {
  return new Promise((resolve) => {
    const done = () => pc.iceGatheringState === 'complete' && resolve();
    pc.addEventListener('icegatheringstatechange', done);
    done();
    setTimeout(resolve, 4000);
  });
}

function createLink(role) {
  const pc = new RTCPeerConnection();
  // Negotiated channels: both sides create them, so the two objects behave the same.
  const reliable = pc.createDataChannel('r', { negotiated: true, id: 0 });
  const fast = pc.createDataChannel('u', { negotiated: true, id: 1, ordered: false, maxRetransmits: 0 });
  const handlers = { message: [], close: [] };
  const backlog = [];
  let closed = null;
  let seen = 0;
  let timer = 0;
  const onVisible = () => { seen = performance.now(); };

  const finish = (reason) => {
    if (closed) return;
    closed = reason;
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisible);
    removeEventListener('pagehide', link.close);
    pc.close();
    handlers.close.forEach((fn) => fn(reason));
  };
  const raw = (channel, text) => {
    if (channel.readyState === 'open' && channel.bufferedAmount < 65536) channel.send(text);
  };
  const receive = ({ data }) => {
    const m = parseMessage(data);
    if (!m || closed) return;
    seen = performance.now();
    if (m.t === '_bye') finish('left');
    else if (m.t.startsWith('_')) return;
    else if (handlers.message.length) handlers.message.forEach((fn) => fn(m));
    else if (backlog.length < 50) backlog.push(m);
  };
  reliable.onmessage = fast.onmessage = receive;
  reliable.onclose = () => finish('lost');
  pc.addEventListener('connectionstatechange', () => ['failed', 'closed'].includes(pc.connectionState) && finish('lost'));

  const link = {
    role,
    pc,
    heard: false, // whether any packet from the other phone arrived while connecting
    send(msg, droppable = false) { if (!closed) raw(droppable ? fast : reliable, JSON.stringify(msg)); },
    on(type, fn) {
      handlers[type].push(fn);
      if (type === 'message') backlog.splice(0).forEach((m) => fn(m));
      if (type === 'close' && closed) fn(closed);
    },
    quiet: () => performance.now() - seen,
    close() {
      if (closed) return;
      raw(reliable, '{"t":"_bye"}');
      // Give the goodbye a moment to leave before the connection goes away.
      setTimeout(() => pc.close(), 200);
      closed = 'local';
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      removeEventListener('pagehide', link.close);
      handlers.close.forEach((fn) => fn('local'));
    },
    open(timeout) {
      return new Promise((resolve, reject) => {
        const listen = setInterval(async () => {
          const stats = await pc.getStats().catch(() => []);
          stats.forEach((s) => { if (s.type === 'candidate-pair' && (s.requestsReceived || s.responsesReceived)) link.heard = true; });
        }, 1000);
        const fail = () => { clearTimeout(limit); clearInterval(listen); reject(new Error('connect')); };
        const limit = setTimeout(fail, timeout);
        handlers.close.push(fail);
        const check = () => {
          if (reliable.readyState !== 'open' || fast.readyState !== 'open') return;
          clearTimeout(limit);
          clearInterval(listen);
          seen = performance.now();
          // A hidden phone stops pinging, so the other side gives up instead of waiting forever.
          timer = setInterval(() => {
            if (document.hidden) return;
            raw(fast, '{"t":"_ping"}');
            if (performance.now() - seen > LOST_AFTER) finish('lost');
          }, 500);
          document.addEventListener('visibilitychange', onVisible);
          addEventListener('pagehide', link.close);
          handlers.close.splice(handlers.close.indexOf(fail), 1);
          resolve(link);
        };
        reliable.onopen = fast.onopen = check;
        check();
      });
    },
  };
  return link;
}

/** Host side: show `code`, then `connect(replyCode)` resolves to the open link. */
export async function host({ app, version }) {
  const link = createLink('host');
  await link.pc.setLocalDescription(await link.pc.createOffer());
  await gathered(link.pc);
  link.code = pack(link.pc.localDescription.sdp, { type: 'offer', app, version });
  link.connect = async (reply) => {
    const { sdp, type } = expect(reply, { type: 'answer', app, version });
    link.remote = reply;
    await link.pc.setRemoteDescription({ type, sdp });
    return link.open(15000);
  };
  return link;
}

/** Guest side: give it the host's code, show `code`, then `connect()` waits for the host to scan it. */
export async function guest({ app, version }, offer) {
  const { sdp, type } = expect(offer, { type: 'offer', app, version });
  const link = createLink('guest');
  link.remote = offer;
  await link.pc.setRemoteDescription({ type, sdp });
  await link.pc.setLocalDescription(await link.pc.createAnswer());
  await gathered(link.pc);
  link.code = pack(link.pc.localDescription.sdp, { type: 'answer', app, version });
  link.connect = () => link.open(180000);
  return link;
}

// ---------- camera and QR ----------
export async function makeQR(text) {
  const { qrcode } = await import('./vendor/qrcode.js');
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return qr;
}

function drawQR(canvas, qr) {
  const n = qr.getModuleCount();
  const cell = 8;
  canvas.width = canvas.height = (n + 8) * cell;
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = '#000';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) g.fillRect((x + 4) * cell, (y + 4) * cell, cell, cell);
}

async function reader() {
  try {
    if ((await window.BarcodeDetector?.getSupportedFormats())?.includes('qr_code')) {
      const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      return async (video) => (await detector.detect(video))[0]?.rawValue;
    }
  } catch { /* fall back to jsQR */ }
  await import('./vendor/jsQR.js');
  const jsQR = self.jsQR.default || self.jsQR;
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d', { willReadFrequently: true });
  return async (video) => {
    const k = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * k);
    canvas.height = Math.round(video.videoHeight * k);
    g.drawImage(video, 0, 0, canvas.width, canvas.height);
    const image = g.getImageData(0, 0, canvas.width, canvas.height);
    return jsQR(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' })?.data;
  };
}

const openCamera = () => navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } } });
const stopStream = (stream) => stream?.getTracks().forEach((track) => track.stop());

// ---------- pairing screen ----------
const CSS = `
#play .np, #play .np * { touch-action: pan-y; }
.np { position: absolute; inset: 0; overflow-y: auto; background: var(--bg); padding: 12px; display: flex; }
.np-box { width: 100%; margin: auto; display: flex; flex-wrap: wrap; gap: 14px 24px; align-items: center; justify-content: center; max-width: 760px; }
.np-text { flex: 1 1 260px; max-width: 360px; display: flex; flex-direction: column; gap: 10px; text-align: center; }
.np h2 { font-size: 21px; font-weight: 900; }
.np p, .np li { font-size: 14px; line-height: 1.4; }
.np ul { text-align: left; padding-left: 20px; }
.np .np-step { color: #ffe36b; font-weight: 800; font-size: 13px; }
.np button { min-height: 48px; padding: 0 16px; font-weight: 800; }
.np .np-main { background: #2fbf71; font-size: 17px; }
.np canvas { position: static; inset: auto; width: min(88vw, 82vh, 340px); height: auto; aspect-ratio: 1; border-radius: 8px; image-rendering: pixelated; }
.np video { width: min(88vw, 70vh, 320px); aspect-ratio: 1; object-fit: cover; border-radius: 12px; background: #000; }
.np summary { min-height: 40px; padding-top: 10px; font-size: 13px; opacity: .8; }
.np textarea { width: 100%; height: 64px; font: 12px monospace; border-radius: 8px; padding: 6px; background: #fff; color: #000; user-select: text; -webkit-user-select: text; }
.np details button { width: 100%; margin-top: 6px; min-height: 44px; }
`;

const ERRORS = {
  'bad-code': 'That is not a valid match code.',
  'other-game': 'That code belongs to a different game.',
  version: 'The two phones have different versions of the app. Reload both while online, then try again.',
  'wrong-step': 'That is the code from the other step. Check which phone shows what.',
  'no-network': 'No local network found. Connect to wifi or turn on a hotspot, and allow the camera.',
  connect: 'Could not connect the two phones.',
};

/**
 * Full pairing flow inside `root`. Resolves to an open link, or null if cancelled or aborted.
 */
export function pair(root, { app, version, title = 'Two phones', signal }) {
  if (!document.getElementById('np-css')) {
    document.head.insertAdjacentHTML('beforeend', `<style id="np-css">${CSS}</style>`);
  }
  const el = document.createElement('div');
  el.className = 'np';
  root.append(el);

  return new Promise((resolve) => {
    let attempt = 0; // bumping it abandons every pending step
    let stream = null;
    let link = null;
    let wake = null;
    const lock = async () => { try { wake = await navigator.wakeLock?.request('screen'); } catch { /* optional */ } };
    const relock = () => !document.hidden && lock();
    document.addEventListener('visibilitychange', relock);
    lock();

    const dropCamera = () => { stopStream(stream); stream = null; };
    const reset = () => {
      attempt++;
      dropCamera();
      link?.close();
      link = null;
    };
    const done = (result) => {
      if (!result) reset();
      else { attempt++; dropCamera(); }
      document.removeEventListener('visibilitychange', relock);
      wake?.release().catch(() => {});
      signal?.removeEventListener('abort', abort);
      el.remove();
      resolve(result);
    };
    const abort = () => done(null);
    signal?.addEventListener('abort', abort);

    /** `actions` is a list of [label, handler, primary]. */
    const show = (html, actions, visual) => {
      el.innerHTML = `<div class="np-box"><div class="np-text">${html}</div></div>`;
      const text = el.querySelector('.np-text');
      for (const [label, run, primary] of actions) {
        const b = document.createElement('button');
        b.textContent = label;
        if (primary) b.className = 'np-main';
        b.addEventListener('click', run);
        text.append(b);
      }
      if (visual) el.firstChild.prepend(visual);
      el.scrollTop = 0;
    };

    const choose = () => {
      reset();
      show(`<h2>${title}</h2><p>One phone creates the match, the other joins. You will scan each other's screen once.</p>
        <p>Both phones must be on the <b>same wifi</b>, or one on the other's <b>hotspot</b>. No internet needed.</p>
        ${/Android/.test(navigator.userAgent) ? '<p>First time on Android? Allow <b>Nearby devices</b> for Chrome in the phone settings.</p>' : ''}`,
      [['Create match', create, true], ['Join match', join, true], ['Cancel', abort]]);
    };

    const failed = (error) => {
      const details = error?.message === 'connect' && link?.remote
        ? `<p>This phone: ${networks(link.code)}<br>Other phone: ${networks(link.remote)}<br>Heard from it: ${link.heard ? 'yes' : 'no'}</p>` : '';
      reset();
      const reason = ERRORS[error?.message] || ERRORS.connect;
      show(`<h2>Not connected</h2><p>${reason}</p><ul><li><b>Android:</b> open Settings, Apps, Chrome, Permissions and allow <b>Nearby devices</b> on both phones. Then close Chrome and open it again.</li>
        <li>The phones are on different wifi networks (or one is on mobile data).</li>
        <li>Guest, hotel or office wifi often blocks phones from seeing each other: use a hotspot.</li>
        <li>A VPN or private relay is on: turn it off.</li>
        <li>Camera access was denied: allow it on both phones.</li></ul>${details}`,
      [['Try again', choose, true], ['Cancel', abort]]);
    };

    /** Asked before creating codes: without permission browsers hide the local address. */
    const permit = async (id) => {
      show('<h2>Camera</h2><p>Allow the camera: it scans the other phone and lets the two phones find each other.</p>', [['Cancel', choose]]);
      try {
        const s = await openCamera();
        if (id !== attempt) { stopStream(s); return false; }
        stream = s;
      } catch { /* denied or no camera: the text code still works */ }
      return id === attempt;
    };

    const textBox = (code, onPaste, open) => `<details${open ? ' open' : ''}><summary>No camera? Use the text code</summary>
      ${code ? '<textarea class="np-out" readonly aria-label="Your code"></textarea><button class="np-copy">Copy my code</button>' : ''}
      ${onPaste ? '<textarea class="np-in" aria-label="Paste the other code here" placeholder="Paste the other phone\'s code here"></textarea><button class="np-use">Use pasted code</button>' : ''}</details>`;
    const wireBox = (code, onPaste) => {
      const out = el.querySelector('.np-out');
      if (out) {
        out.value = code;
        el.querySelector('.np-copy').addEventListener('click', () => {
          out.select();
          navigator.clipboard?.writeText(code).catch(() => document.execCommand('copy'));
        });
      }
      el.querySelector('.np-use')?.addEventListener('click', () => onPaste(el.querySelector('.np-in').value.trim()));
    };

    /** Camera view that hands the first matching code to `use`. */
    const scan = async (id, step, heading, want, code, use) => {
      const video = document.createElement('video');
      video.playsInline = true;
      video.muted = true;
      let taken = false;
      const take = (text) => {
        if (taken || id !== attempt) return;
        try { expect(text, { type: want, app, version }); } catch (e) {
          el.querySelector('.np-note').textContent = ERRORS[e.message];
          return;
        }
        taken = true;
        use(text).catch((e) => id === attempt && failed(e));
      };
      show(`<div class="np-step">${step}</div><h2>${heading}</h2><p class="np-note" role="status">Point the camera at the other screen.</p>${textBox(code, take)}`,
        [['Cancel', choose]], video);
      wireBox(code, take);
      try {
        stream ||= await openCamera();
        if (id !== attempt) return dropCamera();
        video.srcObject = stream;
        await video.play();
        const read = await reader();
        while (id === attempt && !taken) {
          if (video.videoWidth) {
            const text = await read(video).catch(() => null);
            if (text) take(text);
          }
          await new Promise((r) => setTimeout(r, 150));
        }
      } catch {
        if (id !== attempt || taken) return;
        video.remove();
        el.querySelector('.np-note').textContent = 'Camera not available. Paste the code from the other phone instead.';
        el.querySelector('details').open = true;
      }
    };

    const showCode = async (step, heading, note, code, actions) => {
      const canvas = document.createElement('canvas');
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', 'Match code as a QR image');
      drawQR(canvas, await makeQR(code));
      show(`<div class="np-step">${step}</div><h2>${heading}</h2><p>${note}</p>${textBox(code)}`, actions, canvas);
      wireBox(code);
    };

    const create = async () => {
      const id = ++attempt;
      try {
        if (!await permit(id)) return;
        const mine = await host({ app, version });
        if (id !== attempt) return mine.close();
        link = mine;
        dropCamera();
        const reply = () => scan(id, 'Step 2 of 2', 'Scan the reply', 'answer', null, async (text) => {
          show('<h2>Connecting...</h2>', [['Cancel', choose]]);
          await mine.connect(text);
          if (id === attempt) done(mine);
        });
        await showCode('Step 1 of 2', 'Show this to your rival', 'They tap "Join match" and scan it. Then tap the button below.', mine.code,
          [['Scan reply', reply, true], ['Cancel', choose]]);
      } catch (e) { if (id === attempt) failed(e); }
    };

    const join = async () => {
      const id = ++attempt;
      try {
        if (!await permit(id)) return;
        await scan(id, 'Step 1 of 2', 'Scan the host\'s code', 'offer', null, async (text) => {
          show('<h2>One moment...</h2>', [['Cancel', choose]]);
          // Candidates are gathered while the camera permission is still fresh.
          const mine = await guest({ app, version }, text);
          dropCamera();
          if (id !== attempt) return mine.close();
          link = mine;
          const open = mine.connect();
          open.catch(() => {});
          await showCode('Step 2 of 2', 'Now the host scans this', 'On the host phone tap "Scan reply". The match starts by itself.', mine.code,
            [['Cancel', choose]]);
          await open;
          if (id === attempt) done(mine);
        });
      } catch (e) { if (id === attempt) failed(e); }
    };

    choose();
  });
}
