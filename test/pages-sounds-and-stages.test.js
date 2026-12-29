import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import * as A from "../dist/index.js";
import { fake, until } from "./fake.js";

/** Waits for a request, and until no more arrive. Both take longer on a busy computer. */
async function quiet({ requests }, before) {
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 40 && requests.length === before; i++) await pause(10);
  for (let seen = -1; seen !== requests.length; await pause(50)) seen = requests.length;
}
const { Client, AypaError, DiscordAPIError, UserError, text, row, button } = A;
const BOT = "80351110224678912",
  G = "900000000000000001",
  CH = "600000000000000001",
  VC = "600000000000000005",
  JOE = "800000000000000003",
  ANN = "800000000000000004",
  M = "500000000000000001",
  R1 = "700000000000000001",
  R2 = "700000000000000002",
  R3 = "700000000000000003",
  PNG = new Uint8Array([0x89, 1, 2]),
  GIF = new Uint8Array([0x47, 1]);
const user = (id) => ({ id, username: "u" + id.at(-1), global_name: null, discriminator: "0", avatar: null }),
  member = (id) => ({ user: user(id), nick: null, roles: [], joined_at: null, flags: 0 });
const col = (a, b = null, c = null) => ({ primary_color: a, secondary_color: b, tertiary_color: c });
const role = (id, position, o = {}) => ({ id, name: "r", color: 5, colors: col(5), permissions: "0", position, ...o });
const sticker = (o = {}) => ({
    id: "41",
    name: "s",
    description: "",
    tags: "wave",
    type: 2,
    format_type: 1,
    guild_id: G,
    ...o,
  }),
  sound = (o = {}) => ({
    sound_id: "51",
    name: "quack",
    volume: 1,
    emoji_id: null,
    emoji_name: "🦆",
    guild_id: G,
    available: true,
    ...o,
  }),
  stage = (o = {}) => ({ id: "61", guild_id: G, channel_id: VC, topic: "T", privacy_level: 2, ...o });
const guild = () => ({
  id: G,
  name: "Home",
  icon: null,
  owner_id: ANN,
  description: null,
  features: [],
  emojis: [],
  stickers: [sticker()],
  roles: [
    role(G, 0),
    role(R1, 1, { icon: "h" }),
    role(R2, 2, { colors: col(1, 2, 3), unicode_emoji: "👍" }),
    role(R3, 3),
  ],
  member_count: 2,
  members: [],
  presences: [],
  voice_states: [],
  stage_instances: [],
  guild_scheduled_events: [],
  channels: [
    { id: CH, type: 0, name: "general" },
    { id: VC, type: 13, name: "Stage" },
  ],
  threads: [],
});
const msg = (o = {}) => ({
  id: M,
  channel_id: CH,
  content: "hi",
  author: user(JOE),
  embeds: [],
  attachments: [],
  ...o,
});
const cb = (q) =>
  q.url.includes("with_response")
    ? { interaction: { response_message_id: M } }
    : q.url.includes("/webhooks/")
      ? msg()
      : undefined;
const run = (name, fn, answer = cb, opts = {}) =>
  test(name, { timeout: 9000 }, async () => {
    const s = await fake(
      async (q, send) => {
        const a = q.url === "/applications/@me" ? { id: "77" } : await answer(q);
        if (a?.fail) return send(a.fail, a.body);
        a === undefined ? send(204) : send(200, a);
      },
      {
        guilds: [G],
        onIdentify: (c) => {
          s.ready(c);
          c.send(0, guild(), 2, "GUILD_CREATE");
        },
      },
    );
    const c = new Client("tok", { intents: ["guilds"], rest: { baseURL: s.base, retries: 0 }, ...opts });
    const log = [],
      errs = [];
    c.on("error", (e) => errs.push(e));
    for (const e of [
      "reactionsClear",
      "typingStart",
      "pinsUpdate",
      "voiceStatusUpdate",
      "stageStart",
      "stageUpdate",
      "stageEnd",
      "stickersUpdate",
      "soundCreate",
      "soundUpdate",
      "soundDelete",
    ])
      c.on(e, (...a) => log.push([e, ...a]));
    let seq = 10,
      ids = 1;
    const push = async (t, d) => {
      const got = new Promise((r) => c.once("raw", r));
      s.conns.at(-1).send(0, d, seq++, t);
      await got;
      await new Promise(setImmediate);
    };
    const raw = (type, data, o = {}) => {
      const id = String(10000000000000000n + BigInt(ids++));
      return {
        id,
        application_id: "77",
        token: "tk" + ids,
        type,
        locale: "en-US",
        guild_id: G,
        channel: { id: CH, type: 0, name: "general" },
        member: { ...member(o.by ?? JOE), permissions: "0" },
        data,
        ...o,
      };
    };
    const act = async (...a) => {
      const before = s.requests.length;
      await push("INTERACTION_CREATE", raw(...a));
      await quiet(s, before);
    };
    const click = (custom_id, by) => act(3, { custom_id, component_type: 2 }, { by, message: msg() });
    const reqs = () =>
      s.requests
        .filter((r) => r.url !== "/gateway/bot" && r.url !== "/applications/@me")
        .map((r) => [
          r.method,
          r.url,
          r.body?.startsWith("{") || r.body?.startsWith("[") ? JSON.parse(r.body) : r.body,
          r.headers["x-audit-log-reason"],
          r.headers["content-type"],
        ]);
    try {
      if (!opts.offline) await c.connect();
      await fn({
        s,
        c,
        log,
        push,
        act,
        click,
        raw,
        reqs,
        errs,
        last: () => reqs().at(-1),
        g: c.guilds.get(G),
        ch: c.channels.get(CH),
        vc: c.channels.get(VC),
      });
      assert.deepEqual(errs, []);
    } finally {
      c.close();
      s.close();
    }
  });
const cmd = (name) => ({ id: "1", name, type: 1 });
const here = (p) => new URL("./fixtures/" + p, import.meta.url);

run("load: files, order and errors", async ({ c, act, click, last }) => {
  // Older versions of Node.js cannot open the TypeScript file in this folder.
  if (!process.features.typescript) return;
  c.order = [];
  await c.load(here("cmds"));
  assert.deepEqual(c.order, ["b", "c", "d", "e.ts", "sub/a"]);
  await act(2, cmd("b"));
  assert.equal(last()[2].data.content, "b");
  await click("x");
  assert.equal(last()[2].data.content, "x");
  await assert.rejects(
    c.load("test/fixtures/cmds"),
    (e) => e instanceof AypaError && /b\.js": The command "b" is already registered/.test(e.message),
  );
  await assert.rejects(c.load(here("bad")), /a\.js": the default export has to be a command/);
  await assert.rejects(c.load(here("none")), /no files to load/);
  await assert.rejects(c.load(here("nope")), /ENOENT/);
  await assert.rejects(c.load(here("throws")), (e) => /a\.js": boom/.test(e.message) && e.cause.message === "boom");
});

const labels = (d) =>
  (d.components ?? []).flatMap((r) => r.components ?? []).map((b) => b.label + (b.disabled ? "!" : ""));
const E = { title: "e" };
run("pages: go back and forth, refuse others, tidy up", async ({ c, act, click, reqs, last }) => {
  let done = false;
  c.command({
    name: "p",
    description: "d",
    run: async (i) => {
      await i.pages(["one", { embeds: [E], components: [row(button({ id: "own", label: "Own" }))] }, "three"], {
        seconds: 1.5,
        ephemeral: true,
      });
      done = true;
    },
  });
  let own = 0;
  c.component("own", (i) => {
    own++;
    return i.deferUpdate();
  });
  await act(2, cmd("p"));
  let d = last()[2].data;
  assert.equal(d.content, "one");
  assert.equal(d.flags, 64);
  assert.deepEqual(labels(d), ["Back!", "1 / 3!", "Next"]);
  await click("aypa:next");
  d = last()[2];
  assert.equal(d.type, 7);
  assert.deepEqual([d.data.content, d.data.embeds, d.data.attachments, d.data.flags], ["", [E], [], undefined]);
  assert.deepEqual(labels(d.data), ["Own", "Back", "2 / 3!", "Next"]);
  await click("aypa:next", ANN);
  d = last()[2];
  assert.deepEqual([d.type, d.data.content, d.data.flags], [4, "These buttons are not for you.", 64]);
  await click("own");
  assert.equal(own, 1);
  await click("aypa:next");
  d = last()[2].data;
  assert.deepEqual([d.content, d.embeds], ["three", []]);
  assert.deepEqual(labels(d), ["Back", "3 / 3!", "Next!"]);
  await click("aypa:back");
  assert.deepEqual(last()[2].data.embeds, [E]);
  const n = reqs().length;
  await until(() => done);
  const [m, url, b] = last();
  assert.equal(reqs().length, n + 1);
  assert.equal(m, "PATCH");
  assert.match(url, /\/webhooks\/77\/tk(?!2\/)\d+\/messages\/@original/, "uses the newest token");
  assert.deepEqual(labels(b), ["Own"]);
  assert.ok(!("attachments" in b));
});
run(
  "pages: quick second click is not lost",
  async ({ s, c, push, raw, act, last }) => {
    c.command({
      name: "p",
      description: "d",
      run: (i) => i.pages(["1", "2", "3"], { seconds: 1.5, labels: { back: "<", next: ">" } }),
    });
    await act(2, cmd("p"));
    assert.deepEqual(labels(last()[2].data), ["<!", "1 / 3!", ">"]);
    for (const _ of [1, 2])
      await push("INTERACTION_CREATE", raw(3, { custom_id: "aypa:next", component_type: 2 }, { message: msg() }));
    await new Promise((r) => setTimeout(r, 250));
    await quiet(s);
    assert.equal(last()[2].data.content, "3");
  },
  async (q) => {
    if (q.body.includes('"type":7')) await new Promise((r) => setTimeout(r, 60));
    return cb(q);
  },
);
run("pages: one page, layouts, defer, mistakes", async ({ c, act, last, reqs, errs }) => {
  const got = {};
  const add = (name, run) => c.command({ name, description: "d", run });
  add("one", async (i) => {
    await i.pages(["x"]);
    got.one = 1;
  });
  add("lay", async (i) => {
    await i.defer();
    await i.pages([{ layout: [text("a")] }, { layout: [text("b")] }], { seconds: 0.1, ephemeral: true });
    got.lay = 1;
  });
  add("none", (i) => i.pages([]));
  add("mix", (i) => i.pages(["a", { layout: [text("b")] }]));
  add("twice", async (i) => {
    await i.reply("a");
    await i.pages(["a", "b"]);
  });
  await act(2, cmd("one"));
  assert.ok(got.one);
  assert.deepEqual(last()[2].data.components, []);
  const before = reqs().length;
  await act(2, cmd("lay"));
  // The first edit shows the page. A second one takes the buttons away at the end.
  const edit = () => reqs().slice(before).find(([method]) => method === "PATCH");
  await until(edit);
  assert.equal(edit()[2].flags, 32768);
  assert.deepEqual(
    edit()[2].components.map((x) => x.type),
    [10, 1],
  );
  await until(() => got.lay);
  assert.deepEqual(
    last()[2].components.map((x) => x.type),
    [10],
  );
  await act(2, cmd("none"));
  assert.match(errs.splice(0)[0].message, /at least one page/);
  await act(2, cmd("mix"));
  assert.match(errs.splice(0)[0].message, /all pages have a layout or none/);
  await act(2, cmd("twice"));
  assert.match(errs.splice(0)[0].message, /already answered/);
});
run(
  "pages: a deleted message is fine at the end",
  async ({ c, act }) => {
    let done;
    c.command({
      name: "p",
      description: "d",
      run: async (i) => {
        await i.pages(["1", "2"], { seconds: 0.1 });
        done = 1;
      },
    });
    await act(2, cmd("p"));
    await until(() => done);
  },
  (q) => (q.method === "PATCH" ? { fail: 404, body: { code: 10008, message: "Unknown Message" } } : cb(q)),
);
run("confirm", async ({ c, act, click, last, reqs }) => {
  const got = [];
  c.command({
    name: "c",
    description: "d",
    run: async (i) => {
      const ok = await i.confirm(
        { content: "Sure?", ephemeral: true, files: [{ name: "a.txt", data: "x" }] },
        { danger: true, seconds: 0.4, denied: "No!" },
      );
      got.push(ok);
      await i.editReply(ok ? "gone" : "kept");
    },
  });
  c.command({
    name: "s",
    description: "d",
    run: async (i) => got.push(await i.confirm("Sure?", { labels: { yes: "Ja", no: "Nein" } })),
  });
  await act(2, cmd("c"));
  assert.match(last()[2], /"flags":64/);
  assert.match(last()[2], /"style":4[^}]*"label":"Yes"/);
  await click("aypa:yes", ANN);
  assert.equal(last()[2].data.content, "No!");
  await click("aypa:yes");
  const [u, e] = reqs().slice(-2);
  assert.equal(u[2].type, 7);
  assert.deepEqual(u[2].data.components, []);
  assert.equal(u[2].data.content, "Sure?");
  assert.ok(!("attachments" in u[2].data));
  assert.equal(u[2].data.flags, undefined);
  assert.equal(e[2].content, "gone");
  await act(2, cmd("s"));
  assert.deepEqual(labels(last()[2].data), ["Ja", "Nein"]);
  await click("aypa:no");
  await act(2, cmd("c"));
  await until(() => got.length === 3);
  assert.deepEqual(got, [true, false, false]);
});

const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const KEY = Buffer.from(publicKey.export({ format: "jwk" }).x, "base64url").toString("hex");
const signed = (body, o = {}) => {
  const b = typeof body === "string" ? body : JSON.stringify(body),
    t = o.t ?? "1700000000";
  return {
    method: "POST",
    headers: {
      "x-signature-timestamp": t,
      "x-signature-ed25519": sign(null, Buffer.from(t + b), privateKey).toString("hex"),
      "content-type": "application/json",
      ...o.headers,
    },
    body: o.body ?? b,
  };
};
const web = (name, fn, answer) =>
  run(
    name,
    async (t) =>
      fn({ ...t, call: (body, o, opts) => t.c.handleRequest(new Request("http://x/", signed(body, o)), opts) }),
    answer,
    { intents: undefined, publicKey: KEY, offline: true },
  );
web("web: signatures and pings", async ({ c, call, s }) => {
  const ok = await call({ type: 1 });
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get("content-type"), /application\/json/);
  assert.deepEqual(await ok.json(), { type: 1 });
  for (const o of [
    { body: '{"type":1 }' },
    { headers: { "x-signature-timestamp": "1700000001" } },
    { headers: { "x-signature-ed25519": "00".repeat(64) } },
    { headers: { "x-signature-ed25519": "zz" } },
  ])
    assert.equal((await call({ type: 1 }, o)).status, 401);
  assert.equal((await c.handleRequest(new Request("http://x/", { method: "POST", body: "{}" }))).status, 401);
  assert.equal((await c.handleRequest(new Request("http://x/"))).status, 405);
  assert.equal(s.requests.length, 0);
  assert.throws(() => new Client("t", { publicKey: "abc" }), /64 characters/);
  const plain = new Client("t", { intents: [] });
  await assert.rejects(plain.listen(0), /publicKey/);
  await assert.rejects(plain.handleRequest(new Request("http://x")), /publicKey/);
  assert.throws(() => new Client("t", {}), /intents/);
  assert.throws(() => new Client("t", { publicKey: undefined }), /public key is missing/);
});
web("web: answers once the person has an answer", async ({ c, call, raw, reqs, s }) => {
  let end,
    ended = false;
  const wait = new Promise((r) => (end = r));
  c.command({
    name: "slow",
    description: "d",
    run: async (i) => {
      await i.defer();
      await wait;
      await i.editReply("done");
      ended = true;
    },
  });
  const work = [];
  const t = performance.now();
  const r = await call(raw(2, cmd("slow")), {}, { waitUntil: (p) => work.push(p) });
  assert.equal(r.status, 202);
  assert.equal(await r.text(), "");
  assert.ok(performance.now() - t < 1500);
  assert.equal(reqs().length, 1);
  assert.match(reqs()[0][1], /callback$/);
  assert.ok(!ended);
  end();
  await work[0];
  assert.ok(ended);
  assert.equal(reqs().at(-1)[2].content, "done");
  assert.equal(s.conns.length, 0);
});
web("web: claimed clicks, forms, autocomplete, errors", async ({ c, call, raw, reqs, errs }) => {
  const got = [];
  c.command({
    name: "c",
    description: "d",
    options: { q: { type: "string", description: "d", autocomplete: () => ["a"] } },
    run: async (i) => got.push(await i.confirm("?")),
  });
  c.command({
    name: "bad",
    description: "d",
    run() {
      throw new UserError("Nope");
    },
  });
  c.command({
    name: "f",
    description: "d",
    run: async (i) => {
      const f = await i.askForm({ title: "t", fields: { a: { label: "A" } } });
      await f.reply(f.fields.a);
    },
  });
  assert.equal((await call(raw(2, cmd("c")))).status, 202);
  await until(() => c.waiters);
  await new Promise((r) => setTimeout(r, 20));
  const t = performance.now();
  await call(raw(3, { custom_id: "aypa:yes", component_type: 2 }, { message: msg() }));
  assert.ok(performance.now() - t < 1500);
  await until(() => got.length);
  assert.deepEqual(got, [true]);
  await call(raw(4, { ...cmd("c"), options: [{ name: "q", type: 3, value: "", focused: true }] }));
  assert.equal(reqs().at(-1)[2].type, 8);
  await call(raw(2, cmd("bad")));
  assert.equal(reqs().at(-1)[2].data.content, "Nope");
  await call(raw(2, cmd("f")));
  const id = reqs().at(-1)[2].data.custom_id;
  await call(
    raw(5, { custom_id: id, components: [{ type: 18, component: { type: 4, custom_id: "a", value: "hey" } }] }),
  );
  assert.equal(reqs().at(-1)[2].data.content, "hey");
});
web("web: nobody answers", async ({ call, raw }) => {
  const t = performance.now();
  assert.equal((await call(raw(2, cmd("unknown")))).status, 202);
  const ms = performance.now() - t;
  assert.ok(ms > 2400 && ms < 2950, String(ms));
});
web("web: listen()", async ({ c, raw, last }) => {
  c.command({ name: "a", description: "d", run: (i) => i.reply("ü") });
  const server = await c.listen(0),
    url = `http://127.0.0.1:${server.address().port}/any`;
  await assert.rejects(c.listen(0), /already listening/);
  const p = await fetch(url, signed({ type: 1 }));
  assert.deepEqual([p.status, await p.json()], [200, { type: 1 }]);
  assert.equal((await fetch(url, signed(raw(2, { ...cmd("a"), x: "😀é" })))).status, 202);
  assert.equal(last()[2].data.content, "ü");
  assert.equal((await fetch(url)).status, 405);
  assert.equal((await fetch(url, { method: "POST", body: "{}" })).status, 401);
  assert.equal(
    await fetch(url, { method: "POST", body: "x".repeat(5e6) }).then(
      (r) => r.status,
      () => 413,
    ),
    413,
  );
  assert.equal((await fetch(url, signed({ type: 1 }))).status, 200);
  const other = new Client("t", { publicKey: KEY });
  await assert.rejects(other.listen(server.address().port), /EADDRINUSE/);
  c.close();
  await assert.rejects(fetch(url, signed({ type: 1 })));
  await c.listen(0);
});

run(
  "stickers",
  async ({ c, g, reqs, last, push, log }) => {
    assert.equal(g.stickers[0].description, null);
    const x = await g.createSticker({ name: "Näme", emoji: "wave", image: PNG, reason: "r" });
    const [m, url, body, reason, type] = last();
    assert.deepEqual([m, url, reason], ["POST", `/guilds/${G}/stickers`, "r"]);
    assert.match(type, /^multipart\/form-data; boundary=/);
    for (const p of [
      /name="name"\r\n\r\nNäme/,
      /name="description"\r\n\r\n\r\n/,
      /name="tags"\r\n\r\nwave/,
      /name="file"; filename="sticker.png"\r\nContent-Type: image\/png/,
    ])
      assert.match(body, p);
    assert.ok(!body.includes("payload_json"));
    await assert.rejects(g.createSticker({ name: "a", emoji: "a", image: new Uint8Array([1]) }), /PNG, APNG or GIF/);
    await g.createSticker({ name: "a", emoji: "a", image: GIF });
    assert.match(last()[2], /sticker\.gif/);
    await x.edit({ emoji: "hi", description: null });
    assert.deepEqual(last().slice(0, 3), ["PATCH", `/guilds/${G}/stickers/41`, { description: null, tags: "hi" }]);
    await x.delete("bye");
    assert.deepEqual([last()[0], last()[3]], ["DELETE", "bye"]);
    assert.deepEqual(
      [1, 2, 3, 4].map((f) => new A.Sticker(c, G, sticker({ format_type: f })).url.split("/").at(-1)),
      ["41.png", "41.png", "41.json", "41.gif"],
    );
    await push("GUILD_STICKERS_UPDATE", { guild_id: G, stickers: [] });
    const [, e] = log[0];
    assert.equal(e.old[0].id, "41");
    assert.deepEqual(e.stickers, []);
    assert.deepEqual(g.stickers, []);
  },
  () => sticker(),
);
run(
  "sounds",
  async ({ c, g, vc, last, push, log }) => {
    const [a] = await g.fetchSounds(),
      [d] = await c.fetchDefaultSounds();
    assert.deepEqual([a.emoji, a.guildId, d.guildId, d.emoji], ["🦆", G, null, "x:9"]);
    await vc.playSound(a);
    assert.deepEqual(last().slice(0, 3), [
      "POST",
      `/channels/${VC}/send-soundboard-sound`,
      { sound_id: "51", source_guild_id: G },
    ]);
    await vc.playSound(d);
    assert.deepEqual(last()[2], { sound_id: "1" });
    await assert.rejects(d.delete(), AypaError);
    await assert.rejects(d.edit({ name: "x" }), /cannot be changed/);
    for (const [b, t] of [
      [[0x4f, 0x67], "ogg"],
      [[0x49, 0x44], "mpeg"],
      [[0xff, 0xfb], "mpeg"],
    ]) {
      await g.createSound({ name: "n", audio: new Uint8Array(b), emoji: "e:9" });
      assert.match(last()[2].sound, new RegExp(`^data:audio/${t};base64,`));
      assert.deepEqual([last()[2].emoji_id, last()[2].emoji_name], ["9", null]);
    }
    await assert.rejects(g.createSound({ name: "n", audio: PNG }), /MP3 or OGG/);
    await a.edit({ volume: 0.5, reason: "r" });
    assert.deepEqual(last().slice(2, 4), [{ volume: 0.5 }, "r"]);
    await a.edit({ emoji: null });
    assert.deepEqual(last()[2], { emoji_id: null, emoji_name: null });
    await push("GUILD_SOUNDBOARD_SOUND_CREATE", sound());
    await push("GUILD_SOUNDBOARD_SOUND_UPDATE", sound());
    await push("GUILD_SOUNDBOARD_SOUNDS_UPDATE", {
      guild_id: G,
      soundboard_sounds: [sound({ guild_id: undefined }), sound()],
    });
    await push("GUILD_SOUNDBOARD_SOUND_DELETE", { sound_id: "51", guild_id: G });
    assert.deepEqual(
      log.map((x) => x[0]),
      ["soundCreate", "soundUpdate", "soundUpdate", "soundUpdate", "soundDelete"],
    );
    assert.equal(log[2][1].guildId, G);
    assert.deepEqual(log.at(-1)[1], { id: "51", guildId: G });
  },
  (q) =>
    q.url === "/soundboard-default-sounds"
      ? [sound({ sound_id: "1", guild_id: undefined, emoji_id: "9", emoji_name: "x" })]
      : q.url.endsWith("send-soundboard-sound")
        ? undefined
        : q.method === "GET"
          ? { items: [sound()] }
          : sound(),
);
const state = (o = {}) => ({
  guild_id: G,
  channel_id: VC,
  user_id: BOT,
  session_id: "s",
  deaf: false,
  mute: false,
  self_deaf: false,
  self_mute: false,
  self_video: false,
  suppress: true,
  request_to_speak_timestamp: null,
  ...o,
});
run("voice: join, leave, speak", async ({ c, vc, s, push, last }) => {
  const sent = () => s.conns[0].got.filter((p) => p.op === 4).map((p) => p.d);
  const j = vc.joinVoice();
  await until(() => sent().length);
  assert.deepEqual(sent()[0], { guild_id: G, channel_id: VC, self_mute: false, self_deaf: false });
  let done = false;
  j.then(() => (done = true));
  await push("VOICE_STATE_UPDATE", state({ user_id: JOE }));
  await push("VOICE_STATE_UPDATE", state({ channel_id: CH }));
  assert.ok(!done);
  await push("VOICE_STATE_UPDATE", state());
  await j;
  const k = vc.joinVoice({ muted: true });
  await push("VOICE_SERVER_UPDATE", { guild_id: G, token: "t", endpoint: null });
  await k;
  assert.equal(sent()[1].self_mute, true);
  const me = new A.VoiceState(c, G, state()),
    joe = new A.VoiceState(
      c,
      G,
      state({ user_id: JOE, request_to_speak_timestamp: "2026-01-01T00:00:00Z", suppress: false }),
    );
  assert.ok(me.inAudience && !joe.inAudience && !me.askedToSpeakAt);
  assert.equal(joe.askedToSpeakAt.getUTCFullYear(), 2026);
  await me.setSpeaker(true);
  assert.deepEqual(last().slice(0, 3), ["PATCH", `/guilds/${G}/voice-states/@me`, { channel_id: VC, suppress: false }]);
  await joe.setSpeaker(false);
  assert.match(last()[1], new RegExp(JOE));
  assert.equal(last()[2].suppress, true);
  await vc.leaveVoice();
  await until(() => sent().length === 3);
  assert.equal(sent()[2].channel_id, null);
  await assert.rejects(new A.Channel(c, { id: "1", type: 1 }).joinVoice(), /only join voice channels in servers/);
  c.close();
  await assert.rejects(vc.joinVoice(), /not connected/);
  await assert.rejects(vc.leaveVoice(), /not connected/);
});
run(
  "stages and voice status",
  async ({ vc, last, push, log }) => {
    const x = await vc.startStage({ topic: "T", notify: true, scheduledEventId: "9", reason: "r" });
    assert.deepEqual(last().slice(0, 4), [
      "POST",
      "/stage-instances",
      { channel_id: VC, topic: "T", privacy_level: 2, send_start_notification: true, guild_scheduled_event_id: "9" },
      "r",
    ]);
    await x.edit({ topic: "U", reason: "q" });
    assert.deepEqual(last().slice(0, 4), ["PATCH", `/stage-instances/${VC}`, { topic: "U" }, "q"]);
    await x.end("z");
    assert.deepEqual([last()[0], last()[3]], ["DELETE", "z"]);
    assert.equal((await vc.fetchStage()).topic, "T");
    await vc.setVoiceStatus(null, "r");
    assert.deepEqual(last().slice(0, 4), ["PUT", `/channels/${VC}/voice-status`, { status: null }, "r"]);
    for (const t of ["CREATE", "UPDATE", "DELETE"]) await push("STAGE_INSTANCE_" + t, stage());
    await push("VOICE_CHANNEL_STATUS_UPDATE", { id: VC, guild_id: G, status: "" });
    assert.deepEqual(
      log.map((x) => x[0]),
      ["stageStart", "stageUpdate", "stageEnd", "voiceStatusUpdate"],
    );
    assert.deepEqual(log[3][1], { channelId: VC, guildId: G, status: null });
  },
  (q) => (q.url.includes("voice-status") || q.method === "DELETE" ? undefined : stage()),
);
let ROLES;
run(
  "roles: colors, icons, order",
  async ({ g, last, reqs }) => {
    const r = g.roles.get(R1),
      r2 = g.roles.get(R2);
    assert.deepEqual(
      [r.colors, r2.colors, r.iconURL, r.emoji, r2.emoji, r2.iconURL],
      [[5], [1, 2, 3], `https://cdn.discordapp.com/role-icons/${R1}/h.png`, null, "👍", null],
    );
    for (const [color, b] of [
      [7, col(7)],
      [[1, 2], col(1, 2)],
      ["holographic", col(11127295, 16759788, 16761760)],
      [0, col(0)],
    ]) {
      await r.edit({ color });
      assert.deepEqual(last()[2], { colors: b });
    }
    await r.edit({ icon: PNG });
    assert.match(last()[2].icon, /^data:image\/png/);
    assert.equal(last()[2].unicode_emoji, null);
    await r.edit({ icon: "👍" });
    assert.deepEqual(last()[2], { icon: null, unicode_emoji: "👍" });
    await r.edit({ icon: null });
    assert.deepEqual(last()[2], { icon: null, unicode_emoji: null });
    await r.edit({ name: "x" });
    assert.deepEqual(last()[2], { name: "x" });
    ROLES = [role(R3, 3), role(G, 0), role(R2, 2), role(R1, 1)];
    await r.moveAbove(R2, "why");
    assert.deepEqual(last().slice(0, 4), [
      "PATCH",
      `/guilds/${G}/roles`,
      [
        { id: R2, position: 1 },
        { id: R1, position: 2 },
      ],
      "why",
    ]);
    await g.roles.get(R3).moveBelow(R1);
    assert.deepEqual(last()[2], [
      { id: R3, position: 1 },
      { id: R1, position: 2 },
      { id: R2, position: 3 },
    ]);
    const n = reqs().length;
    await r.moveBelow(R2);
    assert.equal(reqs().length, n + 1, "already there");
    await r.moveAbove(G);
    assert.equal(reqs().length, n + 2);
    await assert.rejects(r.moveBelow(G), /everyone/);
    await assert.rejects(r.moveAbove("5"), /no other role/);
    await assert.rejects(r.moveAbove(R1), /no other role/);
    ROLES = [role(G, 0), role(R1, 1), role(R2, 1), role(R3, 2)];
    await r.moveBelow(R2);
    assert.deepEqual(
      last()[2],
      [
        { id: R2, position: 2 },
        { id: R3, position: 3 },
      ],
      "R1 is above R2 when both are at 1",
    );
    ROLES = [role(G, 0), role(R1, 1), role(R2, 3), role(R3, 4), role("7", 5)];
    await r.moveAbove(R2);
    assert.deepEqual(
      last()[2],
      [
        { id: R2, position: 1 },
        { id: R1, position: 3 },
      ],
      "gaps stay",
    );
    ROLES = [role(G, 0), role(R2, 1)];
    await assert.rejects(r.moveAbove(R2), /was deleted/);
  },
  (q) => (q.method === "GET" ? ROLES : role(R1, 1)),
);
run(
  "invites for some people; reactions; warnings",
  async ({ c, ch, last, reqs }) => {
    const i = await ch.createInvite({ userIds: [JOE], roleIds: [R1] });
    assert.deepEqual(last()[2], { target_user_ids: [JOE], role_ids: [R1] });
    await i.addUsers(Array.from({ length: 1001 }, (_, n) => String(n)));
    assert.deepEqual(
      reqs()
        .slice(-2)
        .map((r) => [r[1], r[2].user_ids.length]),
      [
        ["/invites/abc/target-users/bulk-add", 1000],
        ["/invites/abc/target-users/bulk-add", 1],
      ],
    );
    await i.removeUsers([JOE]);
    assert.deepEqual(last().slice(0, 3), ["POST", "/invites/abc/target-users/bulk-delete", { user_ids: [JOE] }]);
    const m = new A.Message(c, msg({ attachments: [{ flags: 80 }, {}], embeds: [{ flags: 16 }, { flags: 128 + 32 }] }));
    assert.deepEqual(m.mediaWarnings, ["explicit", "gore", "selfHarm"]);
    assert.deepEqual(new A.Message(c, msg()).mediaWarnings, []);
    assert.deepEqual(A.mediaWarnings({ flags: 64 }), ["gore"]);
    await m.clearReactions();
    assert.deepEqual(last().slice(0, 2), ["DELETE", `/channels/${CH}/messages/${M}/reactions`]);
    await m.clearReactions("<:a:55>");
    assert.match(last()[1], /reactions\/a%3A55$/);
  },
  (q) => (q.url.endsWith("/invites") ? { code: "abc" } : undefined),
);
run("small events and needed intents", async ({ c, push, log }) => {
  const at = { channel_id: CH, message_id: M, guild_id: G };
  await push("MESSAGE_REACTION_REMOVE_ALL", at);
  await push("MESSAGE_REACTION_REMOVE_EMOJI", { ...at, guild_id: undefined, emoji: { id: null, name: "👍" } });
  await push("TYPING_START", { channel_id: CH, guild_id: G, user_id: JOE, timestamp: 1, member: member(JOE) });
  await push("TYPING_START", { channel_id: CH, user_id: JOE, timestamp: 1 });
  await push("CHANNEL_PINS_UPDATE", { channel_id: CH, guild_id: G, last_pin_timestamp: "2026-01-01T00:00:00Z" });
  await push("CHANNEL_PINS_UPDATE", { channel_id: CH });
  assert.deepEqual(log[0], ["reactionsClear", { channelId: CH, messageId: M, guildId: G, emoji: null }]);
  assert.deepEqual(log[1][1], { channelId: CH, messageId: M, guildId: null, emoji: "👍" });
  assert.equal(log[2][1].member.id, JOE);
  assert.deepEqual(log[3][1], { userId: JOE, channelId: CH, guildId: null, member: null });
  assert.equal(log[4][1].lastPinnedAt.getUTCFullYear(), 2026);
  assert.deepEqual(log[5][1], { channelId: CH, guildId: null, lastPinnedAt: null });
  for (const [e, r] of [
    ["typingStart", /guildMessageTyping/],
    ["reactionsClear", /Reactions/],
    ["stickersUpdate", /guildExpressions/],
    ["soundDelete", /guildExpressions/],
  ])
    await assert.rejects(c.waitFor(e), r);
});

run("a broken interaction is only an error event", async ({ push, raw, errs, act, c, last }) => {
  await push("INTERACTION_CREATE", { type: 5, id: "1", token: "t" });
  await until(() => errs.length);
  assert.ok(errs.splice(0)[0] instanceof TypeError);
  c.command({ name: "a", description: "d", run: (i) => i.reply("alive") });
  await act(2, cmd("a"));
  assert.equal(last()[2].data.content, "alive");
});
web("web: a broken interaction is only an error event", async ({ call, errs }) => {
  assert.equal((await call({ type: 5, id: "1", token: "t" })).status, 202);
  assert.ok(errs.splice(0)[0] instanceof TypeError);
});
