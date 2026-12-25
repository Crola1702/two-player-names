import { test } from 'node:test';
import assert from 'node:assert/strict';
import { expect, makeQR, networks, pack, parseMessage, unpack } from '../js/net.js';

globalThis.self = globalThis; // jsQR is a UMD script that registers itself on `self`
await import('../js/vendor/jsQR.js');
const jsQR = globalThis.jsQR.default || globalThis.jsQR;

const fingerprint = Array.from({ length: 32 }, (_, i) => (i * 7).toString(16).padStart(2, '0').toUpperCase()).join(':');
const sdp = (lines) => ['v=0', 'a=ice-ufrag:Ab+/', 'a=ice-pwd:0123456789abcdefghijklmn', `a=fingerprint:sha-256 ${fingerprint}`,
  ...lines, ''].join('\r\n');
const candidate = (host, port = 50000, kind = 'host', proto = 'udp') => `a=candidate:1 1 ${proto} 2113937151 ${host} ${port} typ ${kind}`;
const meta = { type: 'offer', app: 'bunker', version: 1 };
const MDNS = '3f2b1c9a-1111-2222-3333-444455556666.local';

test('SDP survives packing, and useless candidates are dropped', () => {
  const code = pack(sdp([candidate('2001:db8::1'), candidate('192.168.1.7'), candidate(MDNS, 6000), candidate('127.0.0.1'),
    candidate('fe80::1'), candidate('10.0.0.2', 9, 'host', 'tcp'), candidate('8.8.8.8', 1, 'srflx'), candidate('192.168.1.7')]), meta);
  assert.ok(code.length < 200, `${code.length}`);
  const got = unpack(code);
  assert.deepEqual([got.type, got.app, got.version], ['offer', 'bunker', 1]);
  assert.match(got.sdp, new RegExp(`a=fingerprint:sha-256 ${fingerprint}\r\n`));
  assert.match(got.sdp, /a=setup:actpass/);
  assert.deepEqual([...got.sdp.matchAll(/a=candidate:\d+ 1 udp \d+ (\S+) (\d+)/g)].map((m) => m[1]), ['192.168.1.7', MDNS, '2001:db8::1']);
  assert.match(unpack(pack(sdp([candidate('10.1.1.1')]), { ...meta, type: 'answer' })).sdp, /a=setup:active/);
  assert.throws(() => pack(sdp([candidate('127.0.0.1')]), meta), /no-network/);
});

test('a code is summed up by network, without full addresses', () => {
  assert.equal(networks(pack(sdp([candidate('192.168.1.7'), candidate('192.168.1.7', 6000), candidate(MDNS), candidate('2001:db8::1')]), meta)),
    '192.168.1.x, hidden address, IPv6');
});

test('malicious or damaged codes never reach the SDP', () => {
  const good = pack(sdp([candidate('192.168.1.7')]), meta);
  const parts = good.split('|');
  const with_ = (i, v) => parts.map((p, k) => (k === i ? v : p)).join('|');
  const bad = [null, 7, '', 'hello', `${good}|x`, good.replace('2P1', '2P9'), with_(1, 'X'), with_(2, '<img src=x>'), with_(3, '0'),
    with_(4, 'ab'), with_(4, 'abcd\r\na=setup:active'), with_(5, 'x'.repeat(70)), with_(6, 'short'), with_(7, ''),
    with_(7, '1.2.3.4'), with_(7, '1.2.3.4~0'), with_(7, '1.2.3.4~70000'), with_(7, '1.2.3.4~5~6'), with_(7, '999.1.1.1~5'),
    with_(7, 'evil.example.com~5'), with_(7, '1.2.3.4\r\na=x~5'), with_(7, Array(9).fill('1.2.3.4~5').join(',')), 'x'.repeat(5000)];
  for (const code of bad) assert.throws(() => unpack(code), /bad-code/, String(code).slice(0, 80));
  assert.throws(() => expect(good, { ...meta, app: 'other' }), /other-game/);
  assert.throws(() => expect(good, { ...meta, version: 2 }), /version/);
  assert.throws(() => expect(good, { ...meta, type: 'answer' }), /wrong-step/);
});

test('the code round-trips through a real QR image', async () => {
  const code = pack(sdp([candidate(MDNS), candidate(MDNS.replace('3f', '4a'), 6001), candidate('2001:db8:1:2:3:4:5:6'), candidate('192.168.100.200')]), meta);
  const qr = await makeQR(code);
  const n = qr.getModuleCount();
  const k = 4;
  const size = (n + 8) * k;
  const pixels = new Uint8ClampedArray(size * size * 4).fill(255);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = Math.floor(y / k) - 4;
      const c = Math.floor(x / k) - 4;
      if (r >= 0 && c >= 0 && r < n && c < n && qr.isDark(r, c)) pixels.fill(0, (y * size + x) * 4, (y * size + x) * 4 + 3);
    }
  }
  assert.equal(jsQR(pixels, size, size).data, code);
});

test('peer messages are size and shape checked', () => {
  assert.deepEqual(parseMessage('{"t":"i","c":[]}'), { t: 'i', c: [] });
  for (const bad of ['', 'nope', '[]', 'null', '1', '{"t":1}', `{"t":"x","p":"${'a'.repeat(5000)}"}`, new ArrayBuffer(4)]) {
    assert.equal(parseMessage(bad), null);
  }
});
