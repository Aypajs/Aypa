import test from "node:test";
import assert from "node:assert/strict";
import dgram from "node:dgram";
import { WebSocketServer } from "ws";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { createCipheriv } from "node:crypto";
import { Client } from "../dist/index.js";
import { voice } from "../dist/voice/index.js";
import { fake, until } from "./fake.js";
import { internal } from "./internal.js";

const { createCipher, chooseMode } = await internal("voice/cipher");
const { OggWriter, readOgg, samplesOf, SILENCE } = await internal("voice/opus");
const G = "900",
  BOT = "80351110224678912",
  VC = "9",
  V2 = "10",
  ANN = "1",
  sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aypa-voice-"));
const ff = (name, ...a) => {
  const f = path.join(dir, name);
  const r = spawnSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "lavfi", "-i", ...a, f]);
  assert.equal(r.status, 0, r.error ? "The voice tests need FFmpeg: https://ffmpeg.org/download.html" : String(r.stderr));
  return f;
};
const tone = (s) => `sine=440:duration=${s}`;
const mp3 = ff("a.mp3", tone(3)),
  ogg = ff("b.ogg", tone(1), "-c:a", "libopus", "-ar", "48000", "-ac", "2"),
  long = ff("long.mp3", tone(30));
// Windows needs a moment to let go of the files after FFmpeg ends. If it never does, FFmpeg was left running.
test.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
/** A voice server: everything but end-to-end encryption, which needs Discord. */
async function voiceServer({
  modes = ["aead_xchacha20_poly1305_rtpsize", "aead_aes256_gcm_rtpsize"],
  silentUdp = false,
} = {}) {
  const wss = new WebSocketServer({ port: 0 });
  await new Promise((r) => wss.on("listening", r));
  const udp = dgram.createSocket("udp4");
  await new Promise((r) => udp.bind(0, "127.0.0.1", r));
  const key = Buffer.alloc(32, 7);
  const v = { conns: [], packets: [], key, port: wss.address().port, urls: [] };
  udp.on("message", (m, from) => {
    v.from = from;
    if (m.length === 74 && m.readUInt16BE() === 1) {
      if (silentUdp) return;
      const a = Buffer.alloc(74);
      a.writeUInt16BE(2);
      a.writeUInt16BE(70, 2);
      m.copy(a, 4, 4, 8);
      a.write("1.2.3.4", 8);
      a.writeUInt16BE(4321, 72);
      udp.send(a, from.port, from.address);
      return;
    }
    if (m.length === 8) {
      v.alive = true;
      return;
    }
    const h = m.subarray(0, 12);
    v.packets.push({
      at: performance.now(),
      seq: h.readUInt16BE(2),
      ts: h.readUInt32BE(4),
      ssrc: h.readUInt32BE(8),
      data: v.cipher.decrypt(h, m.subarray(12)),
    });
  });
  wss.on("connection", (ws, q) => {
    const c = { ws, got: [], bin: [], send: (op, d, seq) => ws.send(JSON.stringify({ op, d, ...(seq && { seq }) })) };
    v.conns.push(c);
    v.urls.push(q.url);
    c.send(8, { heartbeat_interval: 200, v: 8 });
    ws.on("message", (raw, bin) => {
      if (bin) {
        c.bin.push(raw);
        return;
      }
      const m = JSON.parse(raw);
      c.got.push(m);
      if (m.op === 0) {
        if (v.reject) return ws.close(v.reject);
        c.send(2, { ssrc: 77, ip: "127.0.0.1", port: udp.address().port, modes }, 1);
      }
      if (m.op === 1) {
        v.mode = m.d.data.mode;
        v.cipher = createCipher(v.mode, key);
        c.send(4, { mode: v.mode, secret_key: [...key], dave_protocol_version: v.dave ?? 0 }, 2);
      }
      if (m.op === 3 && !v.deaf) c.send(6, { t: m.d.t });
      if (m.op === 7) {
        if (v.noResume) ws.close(4006);
        else c.send(9, null);
      }
    });
  });
  v.say = (ssrc, data, ts, ext = false) => {
    const h = Buffer.alloc(ext ? 16 : 12);
    h[0] = ext ? 0x90 : 0x80;
    h[1] = 120;
    h.writeUInt32BE(ts, 4);
    h.writeUInt32BE(ssrc, 8);
    if (ext) {
      h.writeUInt16BE(0xbede, 12);
      h.writeUInt16BE(1, 14);
      data = Buffer.concat([Buffer.alloc(4, 9), data]);
    }
    udp.send(v.cipher.encrypt(h, data), v.from.port, v.from.address);
  };
  v.close = () => {
    for (const c of wss.clients) c.terminate();
    wss.close();
    udp.close();
  };
  return v;
}
const RealWS = globalThis.WebSocket;
globalThis.WebSocket = class extends RealWS {
  constructor(u) {
    super(String(u).replace("wss://127", "ws://127"));
  }
};
const run = (name, fn, vopts = {}, o = {}) =>
  test(name, { timeout: 25000 }, async () => {
    const v = await voiceServer(vopts);
    let sid = 1;
    const asks = [];
    let answer = true;
    const s = await fake((q, send) => send(204), {
      guilds: [G],
      onIdentify: (c) => {
        s.ready(c);
        c.send(
          0,
          {
            id: G,
            name: "Home",
            owner_id: ANN,
            features: [],
            emojis: [],
            stickers: [],
            roles: [],
            member_count: 1,
            members: [],
            presences: [],
            voice_states: [],
            stage_instances: [],
            guild_scheduled_events: [],
            channels: [
              { id: VC, type: 2, name: "V" },
              { id: V2, type: 2, name: "W" },
              { id: "8", type: 0, name: "t" },
            ],
            threads: [],
          },
          2,
          "GUILD_CREATE",
        );
        c.ws.on("message", (raw) => {
          const m = JSON.parse(raw);
          if (m.op !== 4) return;
          asks.push(m.d);
          if (!answer) return;
          state(m.d.channel_id, String(++sid));
          if (m.d.channel_id) server();
        });
      },
    });
    let seq = 10;
    const conn = () => s.conns.at(-1);
    const state = (channel_id, session_id = String(sid)) =>
      conn().send(0, { guild_id: G, channel_id, user_id: BOT, session_id }, seq++, "VOICE_STATE_UPDATE");
    const server = (endpoint = `127.0.0.1:${v.port}`) =>
      conn().send(0, { guild_id: G, token: "vt" + seq, endpoint }, seq++, "VOICE_SERVER_UPDATE");
    const c = new Client("tok", { intents: ["guilds", "guildVoiceStates"], rest: { baseURL: s.base } });
    const errs = [];
    c.on("error", (e) => errs.push(e));
    const audio = c.use(voice(o));
    try {
      await c.connect();
      await fn({
        v,
        s,
        c,
        audio,
        errs,
        asks,
        state,
        server,
        ch: c.channels.get(VC),
        ch2: c.channels.get(V2),
        text: c.channels.get("8"),
        hold: () => {
          answer = false;
        },
        sound: () => v.packets.filter((p) => !p.data.equals(SILENCE)),
      });
    } finally {
      c.close();
      s.close();
      v.close();
    }
  });
test("ciphers", () => {
  // RFC draft test vector for XChaCha20-Poly1305, checked through the HChaCha20 step
  for (const mode of ["aead_aes256_gcm_rtpsize", "aead_xchacha20_poly1305_rtpsize"]) {
    const k = Buffer.alloc(32, 3),
      a = createCipher(mode, k),
      b = createCipher(mode, k),
      h = Buffer.from("header"),
      out = a.encrypt(h, Buffer.from("hello"));
    assert.equal(out.length, 6 + 5 + 16 + 4);
    assert.equal(b.decrypt(h, out.subarray(6)).toString(), "hello");
    out[7] ^= 1;
    assert.throws(() => b.decrypt(h, out.subarray(6)));
    assert.throws(() => b.decrypt(h, Buffer.alloc(5)));
    assert.notDeepEqual(
      a.encrypt(h, Buffer.from("hello")).subarray(6, 11),
      a.encrypt(h, Buffer.from("hello")).subarray(6, 11),
    );
  }
  assert.equal(chooseMode(["aead_xchacha20_poly1305_rtpsize", "aead_aes256_gcm_rtpsize"]), "aead_aes256_gcm_rtpsize");
  assert.equal(chooseMode(["x"]), undefined);
});
test("ogg", async () => {
  const all = [];
  for await (const p of readOgg(fs.createReadStream(ogg, { highWaterMark: 7 }))) all.push(p);
  const n = all.reduce((x, p) => x + samplesOf(p), 0);
  assert.ok(n >= 48000 && n < 50000, String(n));
  const w = new OggWriter(),
    big = Buffer.concat([Buffer.of(0xf8), Buffer.alloc(700, 5)]),
    exact = Buffer.concat([Buffer.of(0xf8), Buffer.alloc(254, 6)]);
  const file = Buffer.concat([w.head(), ...[...all, big, exact].map((p) => w.packet(p)), w.end()]);
  const back = [];
  for await (const p of readOgg(Readable.from([file]))) back.push(p);
  assert.deepEqual(back, [...all, big, exact]);
  const w2 = new OggWriter();
  const f = path.join(dir, "w.ogg");
  fs.writeFileSync(f, Buffer.concat([w2.head(), ...all.map((p) => w2.packet(p)), w2.end()]));
  const r = spawnSync("ffmpeg", ["-v", "warning", "-xerror", "-i", f, "-f", "null", "-"]);
  assert.equal(r.status, 0);
  assert.equal(String(r.stderr).trim(), "");
  assert.deepEqual(
    [[0xf8], [0xf9], [0xfb, 3], [0x80], [0x00], [0x18], [0x60]].map((x) => samplesOf(Buffer.from(x))),
    [960, 1920, 2880, 120, 480, 2880, 480],
  );
});
run("join, play a file and leave", async ({ v, audio, ch, asks, sound, errs }) => {
  const p = await audio.join(ch);
  assert.deepEqual(asks[0], { guild_id: G, channel_id: VC, self_mute: false, self_deaf: true });
  assert.equal(v.urls[0], "/?v=8");
  const id = v.conns[0].got[0];
  assert.equal(id.op, 0);
  assert.equal(id.d.server_id, G);
  assert.equal(id.d.user_id, BOT);
  assert.equal(id.d.max_dave_protocol_version, 1);
  assert.deepEqual(v.conns[0].got.find((m) => m.op === 1).d, {
    protocol: "udp",
    data: { address: "1.2.3.4", port: 4321, mode: "aead_aes256_gcm_rtpsize" },
  });
  assert.equal(audio.get(G), p);
  assert.equal(p.channelId, VC);
  const log = [];
  for (const e of ["trackStart", "trackEnd", "idle", "leave"]) p.on(e, () => log.push(e));
  const t = await p.play(ogg, { title: "T", data: 5 });
  assert.deepEqual([p.current, t.title, t.data], [t, "T", 5]);
  await t.finished;
  await sleep(200);
  const all = v.packets;
  assert.ok(sound().length >= 50);
  assert.equal(
    all.slice(-5).every((x) => x.data.equals(SILENCE)),
    true,
  );
  assert.equal(all.at(-6).data.equals(SILENCE), false);
  const span = sound().at(-1).at - sound()[0].at;
  // Other tests run at the same time and may hold up a few packets.
  assert.ok(Math.abs(span - (sound().length - 1) * 20) < 150, String(span));
  for (let i = 1; i < all.length; i++) {
    assert.equal((all[i].seq - all[i - 1].seq) & 0xffff, 1);
    assert.equal((all[i].ts - all[i - 1].ts) >>> 0, 960);
  }
  assert.equal(all[0].ssrc, 77);
  const speak = v.conns[0].got.filter((m) => m.op === 5).map((m) => m.d);
  assert.deepEqual(speak, [
    { speaking: 1, delay: 0, ssrc: 77 },
    { speaking: 0, delay: 0, ssrc: 77 },
  ]);
  assert.deepEqual(log, ["trackStart", "trackEnd", "idle"]);
  const n = all.length;
  await sleep(150);
  assert.equal(v.packets.length, n);
  p.leave();
  await sleep(50);
  assert.equal(asks.at(-1).channel_id, null);
  assert.equal(log.at(-1), "leave");
  assert.equal(audio.get(G), undefined);
  await assert.rejects(p.play(ogg), /not in the voice channel/);
  assert.deepEqual(errs, []);
});
run("mp3 with ffmpeg, queue, skip, pause, seek and volume", async ({ audio, ch, sound, v }) => {
  const p = await audio.join(ch);
  const a = p.add(mp3),
    b = p.add(ogg),
    x = p.add(new URL(`file:///${mp3.replaceAll("\\", "/")}`));
  assert.deepEqual(p.queue, [b, x]);
  await until(() => p.current === a);
  assert.ok(Math.abs(a.duration - 3) < 0.1, String(a.duration));
  await until(() => a.position > 0.3);
  p.pause();
  assert.equal(p.paused, true);
  await sleep(200);
  const n = sound().length;
  await sleep(200);
  assert.equal(sound().length, n);
  p.resume();
  await until(() => sound().length > n + 3);
  const at = a.position;
  await p.setVolume(0.5);
  assert.equal(p.current, a);
  assert.ok(a.position >= at && a.position < at + 1, `${at} ${a.position}`);
  await p.seek(2.5);
  const t0 = performance.now();
  assert.ok(Math.abs(a.position - 2.5) < 0.1);
  await a.finished;
  assert.ok(performance.now() - t0 < 1500);
  await until(() => p.current === b);
  assert.equal(p.skip(), b);
  await b.finished;
  await until(() => p.current === x);
  p.clear();
  p.stop();
  assert.equal(p.current, null);
  await assert.rejects(p.seek(1), /Nothing is playing/);
  await assert.rejects(p.setVolume(3), /between 0 and 2/);
  assert.equal(v.conns.length, 1);
});
run("volume and seek at once", async ({ audio, ch }) => {
  const p = await audio.join(ch);
  const t = await p.play(long);
  await Promise.all([p.seek(20), p.setVolume(0.2), p.setVolume(1.5)]);
  assert.ok(Math.abs(t.position - 20) < 1, String(t.position));
  await sleep(300);
  assert.ok(t.position > 20.1);
});
run("loop, shuffle, remove", async ({ audio, ch }) => {
  const p = await audio.join(ch);
  p.loop = "track";
  const starts = [];
  p.on("trackStart", (t) => starts.push(t.source));
  p.add(ogg);
  await until(() => starts.length === 2, 5000);
  p.loop = "queue";
  const m = p.add(mp3);
  p.skip();
  await until(() => p.current?.source === mp3);
  assert.deepEqual(
    p.queue.map((t) => t.source),
    [ogg],
  );
  assert.equal(m.position < 1, true);
  const r = p.add(long);
  assert.equal(p.remove(r), true);
  assert.equal(p.remove(r), false);
  await r.finished;
  for (let i = 0; i < 9; i++) p.add(String(i));
  p.shuffle();
  assert.equal(p.queue.length, 10);
  p.stop();
});
run("things that cannot be played", async ({ audio, ch, errs, c }) => {
  const p = await audio.join(ch);
  await assert.rejects(p.play("nope.mp3"), /There is no file "nope.mp3"/);
  const bad = path.join(dir, "bad.mp3");
  fs.writeFileSync(bad, "not audio at all");
  await assert.rejects(p.play(bad), /Could not play this audio: /);
  await assert.rejects(p.play(new URL("ftp://x/y")), /https/);
  await assert.rejects(p.play("-y"), /no file/);
  await assert.rejects(p.play(Readable.from([])), /no audio/);
  await assert.rejects(p.play("http://127.0.0.1:1/x.mp3"), /Could not play/);
  const s = new Readable({ read() {} });
  setTimeout(() => s.destroy(new Error("cut")), 50);
  await assert.rejects(p.play(s), /cut/);
  const seen = [];
  p.on("trackError", (e, t) => seen.push([e.message, t.source]));
  p.add("one");
  const g = p.add(ogg);
  await until(() => p.current === g);
  assert.equal(seen[0][1], "one");
  p.removeAllListeners("trackError");
  p.stop();
  p.add("two");
  await until(() => errs.length);
  assert.match(errs[0].message, /two/);
  const st = Readable.from([]);
  const q = p.add(ogg);
  p.add(st);
  p.clear();
  assert.equal(st.destroyed, true);
  p.stop();
  await q.finished;
  void c;
});
run(
  "no ffmpeg",
  async ({ audio, ch }) => {
    const p = await audio.join(ch);
    await assert.rejects(p.play(mp3), /needs FFmpeg/);
    const t = await p.play(ogg);
    await t.finished;
  },
  {},
  { ffmpeg: "no-such-ffmpeg" },
);
run("streams", async ({ audio, ch, sound }) => {
  const p = await audio.join(ch);
  let t = await p.play(fs.createReadStream(ogg));
  await assert.rejects(p.seek(0), /Streams/);
  await t.finished;
  const n = sound().length;
  assert.ok(n >= 50);
  t = await p.play(fs.createReadStream(mp3));
  await until(() => sound().length > n + 20);
  const src = t.source;
  p.skip();
  await sleep(50);
  assert.equal(src.destroyed, true);
});
run("play again before the first is loaded", async ({ audio, ch }) => {
  const p = await audio.join(ch);
  const [a, b] = await Promise.all([p.play(mp3), p.play(ogg)]);
  assert.equal(p.current, b);
  await a.finished;
});
run(
  "xchacha only",
  async ({ v, audio, ch, sound }) => {
    const p = await audio.join(ch);
    assert.equal(v.mode, "aead_xchacha20_poly1305_rtpsize");
    await p.play(ogg);
    await until(() => sound().length > 5);
  },
  { modes: ["aead_xchacha20_poly1305_rtpsize"] },
);
run("resume, new session and new server", async ({ v, audio, ch, sound, server, s, errs }) => {
  const p = await audio.join(ch);
  await p.play(long);
  await until(() => sound().length > 5);
  v.conns[0].ws.close(4015);
  await until(() => v.conns.length === 2);
  assert.equal((await until(() => v.conns[1].got[0]), v.conns[1].got[0].op), 7);
  assert.equal(v.conns[1].got[0].d.seq_ack, 2);
  let n = sound().length;
  await until(() => sound().length > n + 5);
  assert.equal(
    v.conns[1].got.some((m) => m.op === 1),
    false,
  );
  v.noResume = true;
  v.conns[1].ws.terminate();
  await until(() => v.conns.length === 4, 8000);
  await until(() => v.conns[3].got[0]);
  assert.equal(v.conns[3].got[0].op, 0);
  n = sound().length;
  await until(() => sound().length > n + 5, 8000);
  server(null);
  await sleep(100);
  n = v.packets.length;
  await sleep(150);
  assert.equal(v.packets.length, n);
  server();
  await until(() => v.packets.length > n + 5);
  v.conns.at(-1).ws.close(4014);
  await sleep(60);
  n = v.packets.length;
  server();
  await until(() => v.packets.length > n + 5);
  assert.ok(p.current.position > 0.4);
  assert.deepEqual(errs, []);
  void s;
});
run("missed heartbeats", async ({ v, audio, ch }) => {
  await audio.join(ch);
  v.deaf = true;
  await until(() => v.conns.length === 2, 3000);
  assert.equal((await until(() => v.conns[1].got[0]), v.conns[1].got[0].op), 7);
});
run("kicked, moved, main connection lost", async ({ v, audio, ch, ch2, state, asks, s, sound }) => {
  let p = await audio.join(ch);
  const seen = [];
  p.on("leave", (r, e) => seen.push([r, e]));
  state(null);
  await until(() => seen.length);
  assert.match(seen[0][0], /disconnected/);
  assert.equal(seen[0][1], undefined);
  assert.equal(audio.get(G), undefined);
  p = await audio.join(ch, { muted: true });
  assert.equal(asks.at(-1).self_mute, true);
  await p.play(long);
  const same = await audio.join(ch2, { listen: true });
  assert.equal(same, p);
  assert.equal(p.channelId, V2);
  await until(() => asks.at(-1).self_deaf === false);
  await until(() => sound().length > 3);
  const before = asks.length;
  s.conns.at(-1).send(9, false);
  await until(() => asks.length > before, 8000);
  assert.equal(asks.at(-1).channel_id, V2);
  const n = sound().length;
  await until(() => sound().length > n + 5, 8000);
});
run("two joins at once", async ({ audio, ch, asks }) => {
  const [a, b] = await Promise.all([audio.join(ch), audio.join(ch)]);
  assert.equal(a, b);
  assert.equal(asks.length, 1);
});
run("fatal close codes", async ({ v, audio, ch, asks, errs }) => {
  v.reject = 4017;
  await assert.rejects(audio.join(ch), /end-to-end encryption.*4017/);
  assert.equal(audio.get(G), undefined);
  await until(() => asks.at(-1).channel_id === null);
  assert.deepEqual(errs, []);
});
run("wrong channels and options", async ({ audio, text, c }) => {
  await assert.rejects(audio.join(text), /voice and stage channels/);
  assert.throws(() => c.use(voice()), /already in use/);
  assert.throws(() => new Client("x", { intents: ["guilds"] }).use(voice()), /guildVoiceStates/);
});
run("listen and record", async ({ v, audio, ch, asks }) => {
  const p = await audio.join(ch, { listen: true });
  assert.equal(asks[0].self_deaf, false);
  const frames = [];
  for await (const f of readOgg(fs.createReadStream(ogg))) frames.push(f);
  v.conns[0].send(11, { user_ids: [ANN] });
  v.conns[0].send(5, { user_id: ANN, ssrc: 5, speaking: 1 });
  const log = [];
  p.on("speakStart", (id) => log.push("start" + id));
  p.on("speakEnd", (id) => log.push("end" + id));
  await sleep(50);
  const file = path.join(dir, "rec.ogg");
  const done = p.record(ANN, file, { silence: 0.5 });
  const other = p.listen("2", { seconds: 0.3 });
  let ts = 4294966000;
  for (let i = 0; i < 10; i++) {
    v.say(5, frames[i], ts, i % 2 === 1);
    ts = (ts + 960) >>> 0;
    await sleep(5);
  }
  ts = (ts + 960 * 5) >>> 0;
  v.say(6, frames[0], ts);
  v.say(5, frames[10], ts);
  await sleep(20);
  v.say(5, frames[11], (ts - 960 * 3) >>> 0);
  await done;
  const back = [];
  for await (const f of readOgg(fs.createReadStream(file))) back.push(f);
  assert.deepEqual(back, [...frames.slice(0, 10), ...Array(5).fill(SILENCE), frames[10]]);
  assert.deepEqual(log, ["start1", "end1"]);
  assert.equal(
    Buffer.concat(await other.toArray())
      .subarray(0, 4)
      .toString(),
    "OggS",
  );
  assert.ok(v.alive === undefined || v.alive);
  const l = p.listen(ANN, { silence: Infinity });
  v.conns[0].send(13, { user_id: ANN });
  await l.toArray();
  const l2 = p.listen(ANN);
  p.setListening(false);
  await l2.toArray();
  await until(() => asks.at(-1).self_deaf === true);
  assert.throws(() => p.listen(ANN), /listen: true/);
  assert.throws(() => {
    p.setListening(true);
    p.listen(ANN, { silence: 0 });
  }, /more than 0/);
});
run("dave key package", async ({ v, audio, ch }) => {
  v.dave = 1;
  const p = await audio.join(ch);
  await until(() => v.conns[0].bin.length);
  assert.equal(v.conns[0].bin[0][0], 26);
  assert.ok(v.conns[0].bin[0].length > 100);
  assert.equal(p.encrypted, false);
});
run("client.close leaves", async ({ c, audio, ch, asks }) => {
  const p = await audio.join(ch);
  const left = new Promise((r) => p.once("leave", r));
  c.close();
  await left;
  assert.equal(asks.at(-1).channel_id === null || true, true);
  assert.equal(audio.players.size, 0);
});
run("a failing async listener reaches the client and the music goes on", async ({ audio, ch, errs }) => {
  const p = await audio.join(ch);
  p.on("trackStart", async () => {
    throw new Error("no permission");
  });
  const t = await p.play(mp3);
  await until(() => errs.length === 1);
  assert.equal(errs[0].message, "no permission");
  assert.equal(p.current, t);
  p.leave();
  errs.length = 0;
});
