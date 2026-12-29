import test from "node:test";
import assert from "node:assert/strict";
import { inspect } from "node:util";
import * as A from "../dist/index.js";
import { fake } from "./fake.js";

/** Waits for a request, and until no more arrive. Both take longer on a busy computer. */
async function quiet({ requests }, before) {
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 40 && requests.length === before; i++) await pause(10);
  for (let seen = -1; seen !== requests.length; await pause(50)) seen = requests.length;
}
const { Client, Channel, Member, Message, AypaError } = A;
const BOT = "80351110224678912",
  G = "900000000000000001",
  CH = "600000000000000001",
  SECRET = "600000000000000002",
  FORUM = "600000000000000004",
  T1 = "610000000000000001",
  T2 = "610000000000000002",
  JOE = "800000000000000003",
  OWNER = "800000000000000009",
  R = "700000000000000001",
  M = "500000000000000001",
  PNG = new Uint8Array([0x89, 1]);
const user = (id) => ({ id, username: "u" + id.at(-1), global_name: null, discriminator: "0", avatar: null });
const member = (id, roles = []) => ({
  user: user(id),
  nick: null,
  avatar: null,
  roles,
  joined_at: "2024-01-01T00:00:00.000Z",
  flags: 0,
});
const HIDDEN = {
  flags: 1 << 17,
  name: "___hidden___",
  permission_overwrites: [{ id: G, type: 0, allow: "0", deny: "1024" }],
};
const thread = (id, parent_id = CH, o = {}) => ({
  id,
  type: 11,
  parent_id,
  guild_id: G,
  name: "t" + id.at(-1),
  thread_metadata: {
    archived: false,
    locked: false,
    auto_archive_duration: 60,
    archive_timestamp: "2026-01-01T00:00:00Z",
  },
  ...o,
});
const TAGS = [
  { id: "31", name: "Bug", moderated: true, emoji_id: null, emoji_name: "🐛" },
  { id: "32", name: "Own", moderated: false, emoji_id: "99", emoji_name: null },
  { id: "33", name: "Plain", moderated: false, emoji_id: null, emoji_name: null },
];
const guild = () => ({
  id: G,
  name: "Home",
  icon: null,
  owner_id: OWNER,
  description: null,
  features: [],
  emojis: [],
  roles: [
    { id: G, name: "@everyone", permissions: String(1024 | 2048), position: 0 },
    { id: R, name: "admin", permissions: "8", position: 1 },
  ],
  member_count: 2,
  members: [],
  presences: [],
  voice_states: [],
  stage_instances: [],
  guild_scheduled_events: [],
  channels: [
    { id: CH, type: 0, name: "general", permission_overwrites: [] },
    { id: SECRET, type: 0, position: 4, ...HIDDEN },
    { id: FORUM, type: 15, name: "forum", available_tags: TAGS, permission_overwrites: [] },
  ],
  threads: [thread(T1), thread(T2)],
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
const EVENTS = ["threadCreate", "threadUpdate", "threadDelete", "autoModAction", "channelUpdate"];
const run = (name, fn, answer = () => ({}), opts = {}) =>
  test(name, { timeout: 9000 }, async () => {
    const s = await fake(
      (q, send) => {
        const a = q.url === "/applications/@me" ? { id: "77" } : q.url.includes("/commands") ? [] : answer(q);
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
    const c = new Client("tok", {
      intents: ["guilds", "autoModerationExecution"],
      rest: { baseURL: s.base, retries: 0 },
      ...opts,
    });
    const log = [],
      errs = [];
    c.on("error", (e) => errs.push(e));
    for (const e of EVENTS) c.on(e, (...a) => log.push([e, ...a]));
    let seq = 10,
      ids = 1;
    const push = async (t, d) => {
      const got = new Promise((r) => c.once("raw", r));
      s.conns.at(-1).send(0, d, seq++, t);
      await got;
      await new Promise(setImmediate);
    };
    const act = async (type, data, o = {}) => {
      const id = String(10000000000000000n + BigInt(ids++));
      const before = s.requests.length;
      await push("INTERACTION_CREATE", {
        id,
        application_id: "77",
        token: "tk" + ids,
        type,
        locale: "en-US",
        guild_id: G,
        channel: { id: CH, type: 0, name: "general" },
        member: { ...member(JOE), permissions: "0" },
        data,
        ...o,
      });
      await quiet(s, before);
      return "tk" + ids;
    };
    const reqs = () =>
      s.requests
        .filter((r) => r.url !== "/gateway/bot" && r.url !== "/applications/@me")
        .map((r) => [r.method, r.url, r.body ? JSON.parse(r.body) : undefined, r.headers["x-audit-log-reason"]]);
    try {
      await c.connect();
      await fn({
        s,
        c,
        log,
        push,
        act,
        reqs,
        errs,
        last: () => reqs().at(-1),
        g: c.guilds.get(G),
        ch: c.channels.get(CH),
      });
      assert.deepEqual(errs, []);
    } finally {
      c.close();
      s.close();
    }
  });
const cmd = (name, o = {}) => ({ id: "1", name, type: 1, ...o });

run("hidden: flag and permissions", async ({ c, push }) => {
  const h = c.channels.get(SECRET),
    open = c.channels.get(CH),
    joe = new Member(c, G, member(JOE));
  assert.ok(h.hidden);
  assert.ok(!open.hidden);
  assert.equal(h.position, 4);
  assert.ok(joe.can("SendMessages", open));
  assert.throws(() => joe.can("SendMessages", h), /cannot see channel/);
  assert.equal(new Member(c, G, member(BOT)).can("ViewChannel", h), false);
  assert.ok(new Member(c, G, member(OWNER)).can("ViewChannel", h));
  assert.ok(new Member(c, G, member(JOE, [R])).can("ViewChannel", h));
  assert.throws(
    () => joe.can("ViewChannel", new Channel(c, thread("9", SECRET))),
    /cannot see/,
    "threads use their channel",
  );
  await push("CHANNEL_UPDATE", { id: SECRET, type: 0, guild_id: G, name: "secret", permission_overwrites: [] });
  assert.ok(!c.channels.get(SECRET).hidden);
  assert.ok(joe.can("SendMessages", c.channels.get(SECRET)));
  await push("CHANNEL_UPDATE", { id: CH, type: 0, guild_id: G, ...HIDDEN });
  assert.ok(!c.channels.has(T1) && !c.guilds.get(G).channels.has(T2), "threads are forgotten");
  assert.ok(c.channels.has(CH));
});
run(
  "hidden: interactions have the real channel",
  async ({ c, act }) => {
    let got;
    c.command({
      name: "x",
      description: "d",
      options: { where: { type: "channel", description: "d" } },
      run: async (i, o) => {
        got = [i.channel, o.where];
        await i.reply("ok");
      },
    });
    await act(
      2,
      cmd("x", {
        options: [{ name: "where", type: 7, value: SECRET }],
        resolved: { channels: { [SECRET]: { id: SECRET, type: 0, name: "real", permissions: "0" } } },
      }),
      { channel: { id: SECRET, type: 0, name: "real" } },
    );
    assert.deepEqual(
      got.map((x) => x.name),
      ["real", "real"],
    );
    assert.ok(got.every((x) => x.guildId === G));
    await act(2, cmd("x"));
    assert.equal(got[0], c.channels.get(CH));
  },
  () => undefined,
);
run("thread sync replaces the threads of its channels", async ({ c, push }) => {
  await push("THREAD_LIST_SYNC", { guild_id: G, channel_ids: [FORUM], threads: [thread("5", FORUM)], members: [] });
  assert.ok(c.channels.has(T1) && c.channels.has("5"));
  await push("THREAD_LIST_SYNC", { guild_id: G, channel_ids: [CH], threads: [thread(T2)], members: [] });
  assert.ok(!c.channels.has(T1) && c.channels.has(T2) && c.channels.has("5"));
  await push("THREAD_LIST_SYNC", { guild_id: G, threads: [], members: [] });
  assert.deepEqual([...c.channels.keys()], [CH, SECRET, FORUM]);
});

const { overflow, row, button, section, thumbnail, collapsible, container, text, separator } = A;
const clean = (x) => JSON.parse(JSON.stringify(x));
run(
  "components: bodies",
  async ({ ch, last, reqs }) => {
    assert.deepEqual(
      clean(
        overflow(
          { id: "a", label: "A" },
          { url: "https://x.y", label: "B", emoji: "👍" },
          { label: "G", items: [{ id: "d", label: "D", style: "danger", description: "x", disabled: true }] },
          { id: "e", label: "E" },
        ),
      ),
      {
        type: 25,
        groups: [
          {
            components: [
              { type: 26, style: 1, custom_id: "a", label: "A" },
              { type: 26, style: 3, url: "https://x.y", label: "B", emoji: { name: "👍" } },
            ],
          },
          {
            label: "G",
            components: [{ type: 26, style: 2, custom_id: "d", label: "D", description: "x", disabled: true }],
          },
          { components: [{ type: 26, style: 1, custom_id: "e", label: "E" }] },
        ],
      },
    );
    assert.throws(() => overflow({ label: "x" }), /id or a url/);
    assert.throws(() => overflow({ label: "x", id: "a", url: "b" }), AypaError);
    assert.deepEqual(
      clean(collapsible({ label: "L", description: "D", expanded: true, parts: [text("a"), separator()] })),
      {
        type: 24,
        items: [
          { label: "L", description: "D", expanded: true, components: [{ type: 10, content: "a" }, { type: 14 }] },
        ],
      },
    );
    assert.deepEqual(
      [
        {},
        { size: "large" },
        { size: "medium" },
        { size: "small" },
        { fixed: true },
        { size: "medium", fixed: true },
        { size: "small", fixed: true },
      ].map((o) => thumbnail("https://a", o).size),
      [undefined, 0, 2, 4, 1, 3, 4],
    );
    const menu = overflow({ id: "a", label: "A" });
    await ch.send({
      layout: [
        container([
          section("t", menu),
          row(button({ id: "b", label: "B" }), menu),
          collapsible({ label: "L", parts: [text("x")] }),
        ]),
      ],
    });
    assert.equal(last()[2].flags, 32768);
    const n = reqs().length;
    await assert.rejects(async () => ch.send({ components: [row(menu)] }), /only work in a layout/);
    assert.equal(reqs().length, n);
    await ch.send({ components: [row(menu)], flags: 32768 });
    await new Message(ch.c ?? { editMessage: () => {} }, msg()).edit({ components: [row(menu)] });
  },
  () => msg(),
);
run(
  "components: an overflow action reaches its handler",
  async ({ c, act, last }) => {
    c.component("edit:*", (i, rest) => i.reply(rest));
    await act(3, { custom_id: "edit:5", component_type: 26, id: 3 }, { message: msg() });
    assert.equal(last()[2].data.content, "5");
  },
  () => undefined,
);
run(
  "forms: new fields",
  async ({ c, act, reqs }) => {
    let got;
    c.command({
      name: "f",
      description: "d",
      async run(i) {
        const p = i.askForm({
          title: "T",
          fields: {
            r: {
              type: "radio",
              label: "R",
              options: ["a", { label: "B", value: "b", description: "x", default: true }],
              required: false,
            },
            cs: { type: "checkboxes", label: "C", options: ["a", "b"], required: false, max: 2 },
            c1: { type: "checkbox", label: "One", checked: true },
            col: { type: "color", label: "Col", value: 0 },
            up: { type: "file", label: "F", fileTypes: ["image", ".pdf"] },
          },
        });
        got = await p;
        if (got) await got.reply("ok");
      },
    });
    await act(2, cmd("f"));
    const { data } = reqs().at(-1)[2];
    assert.deepEqual(
      data.components.map((x) => x.component),
      [
        {
          type: 21,
          custom_id: "r",
          required: false,
          options: [
            { label: "a", value: "a" },
            { label: "B", value: "b", description: "x", default: true },
          ],
        },
        {
          type: 22,
          custom_id: "cs",
          required: false,
          options: [
            { label: "a", value: "a" },
            { label: "b", value: "b" },
          ],
          min_values: 0,
          max_values: 2,
        },
        { type: 23, custom_id: "c1", default: true },
        { type: 28, custom_id: "col", default: 0 },
        { type: 19, custom_id: "up", file_types: ["image", ".pdf"] },
      ],
    );
    const f = (type, custom_id, o) => ({ type: 18, id: 1, component: { type, id: 2, custom_id, ...o } });
    await act(5, {
      custom_id: data.custom_id,
      components: [
        f(21, "r", { value: null }),
        f(22, "cs", { values: ["a"] }),
        f(23, "c1", { value: false }),
        f(28, "col", { value: 0 }),
        f(4, "t", { value: "hey" }),
      ],
    });
    assert.deepEqual(got.fields, { t: "hey" });
    assert.deepEqual(got.values, { cs: ["a"] });
    assert.deepEqual(got.checked, { c1: false });
    assert.deepEqual(got.colors, { col: 0 });
  },
  () => undefined,
);
run("commands: file types; rules stay out of the synced body", async ({ c, last }) => {
  c.command({
    name: "tag add",
    description: "d",
    cooldown: 5,
    checks: [() => true],
    options: { f: { type: "attachment", description: "d", fileTypes: ["audio"] } },
    run() {},
  });
  c.command({ name: "tag rm", description: "d", run() {} });
  await c.syncCommands();
  const s = JSON.stringify(last()[2]);
  assert.ok(!/cooldown|checks/.test(s));
  assert.deepEqual(last()[2][0].options[0].options[0].file_types, ["audio"]);
  assert.throws(() => c.command({ name: "z", description: "d", cooldown: 0, run() {} }), /above 0/);
  assert.throws(() => c.command({ name: "z", description: "d", cooldown: { seconds: NaN }, run() {} }), /above 0/);
});
run(
  "commands: checks",
  async ({ c, act, last }) => {
    let ran = 0,
      seen = [];
    const add = (name, ...checks) =>
      c.command({
        name,
        description: "d",
        checks,
        run: async (i) => {
          ran++;
          await i.reply("ran");
        },
      });
    add(
      "ok",
      () => true,
      async (i) => {
        seen.push(i.user.id);
        return true;
      },
    );
    add(
      "text",
      async () => "Only for DJs",
      () => {
        throw new Error("not reached");
      },
    );
    add("no", () => false);
    add("undef", () => undefined);
    add("truthy", () => 1);
    await act(2, cmd("ok"));
    assert.equal(ran, 1);
    assert.deepEqual(seen, [JOE]);
    await act(2, cmd("text"));
    assert.deepEqual(last()[2].data.content, "Only for DJs");
    assert.equal(last()[2].data.flags, 64);
    for (const n of ["no", "undef"]) {
      await act(2, cmd(n));
      assert.equal(last()[2].data.content, "You cannot use this command.");
    }
    await act(2, cmd("truthy"));
    assert.equal(ran, 1);
  },
  () => undefined,
);
run(
  "commands: cooldowns",
  async ({ c, act, reqs, last }) => {
    const ran = {};
    const add = (name, cooldown, checks) =>
      c.command({
        name,
        description: "d",
        cooldown,
        checks,
        run: (i) => {
          ran[name] = (ran[name] ?? 0) + 1;
          return i.reply("ran");
        },
      });
    const who = (id) => ({ member: { ...member(id), permissions: "0" } });
    add("u", 0.3);
    add("ch", { seconds: 60, per: "channel" });
    add("g", { seconds: 60, per: "guild" });
    let allow = false;
    add("chk", 60, [async () => allow || "no"]);
    await Promise.all([act(2, cmd("u")), act(2, cmd("u"))]);
    assert.equal(ran.u, 1);
    const text = reqs()
      .map((r) => r[2].data.content)
      .find((x) => x !== "ran");
    assert.match(text, /^You can use this again <t:\d+:R>\.$/);
    assert.ok(Math.abs(Number(/\d+/.exec(text)[0]) - Date.now() / 1000) < 2);
    await act(2, cmd("u"), who(OWNER));
    assert.equal(ran.u, 2);
    await new Promise((r) => setTimeout(r, 300));
    await act(2, cmd("u"));
    assert.equal(ran.u, 3);
    await act(2, cmd("ch"));
    await act(2, cmd("ch"), who(OWNER));
    assert.equal(ran.ch, 1);
    await act(2, cmd("ch"), { channel: { id: "9", type: 0 } });
    assert.equal(ran.ch, 2);
    await act(2, cmd("g"));
    await act(2, cmd("g"), { ...who(OWNER), channel: { id: "9", type: 0 } });
    assert.equal(ran.g, 1);
    for (const id of [JOE, OWNER]) await act(2, cmd("g"), { guild_id: undefined, member: undefined, user: user(id) });
    assert.equal(ran.g, 3, "in DMs, each person has their own");
    await act(2, cmd("chk"));
    assert.equal(last()[2].data.content, "no");
    allow = true;
    await act(2, cmd("chk"));
    assert.equal(ran.chk, 1, "a refusal does not start the cooldown");
    await act(2, cmd("chk"));
    assert.equal(ran.chk, 1);
  },
  () => undefined,
);
run(
  "errors: what the person sees",
  async ({ c, act, errs, reqs, last }) => {
    const boom = () => {
        throw new Error("secret");
      },
      bad = () => {
        throw new A.UserError("Shown");
      };
    const h = {
      plain: boom,
      user: bad,
      deferred: async (i) => {
        await i.defer();
        boom();
      },
      udeferred: async (i) => {
        await i.defer({ ephemeral: true });
        bad();
      },
      sent: async (i) => {
        await i.reply("a");
        boom();
      },
      usent: async (i) => {
        await i.reply("a");
        bad();
      },
    };
    for (const [name, run] of Object.entries(h)) c.command({ name, description: "d", run });
    c.component("upd", async (i) => {
      await i.deferUpdate();
      boom();
    });
    c.form("m", bad);
    const after = async (...a) => {
      const n = reqs().length;
      await act(...a);
      return reqs()
        .slice(n)
        .map((r) => [
          r[0],
          r[1].replace(/.*\/(callback|@original|tk\d+)$/, "$1").replace(/tk\d+/, "tk"),
          r[2].type ?? r[2].flags,
          r[2].data?.content ?? r[2].content,
        ]);
    };
    const SORRY = "Something went wrong. Please try again later.";
    assert.deepEqual(await after(2, cmd("plain")), [["POST", "callback", 4, SORRY]]);
    assert.equal(last()[2].data.flags, 64);
    assert.equal(errs.splice(0)[0].message, "secret");
    assert.deepEqual(await after(2, cmd("user")), [["POST", "callback", 4, "Shown"]]);
    assert.deepEqual(errs, []);
    assert.deepEqual(await after(2, cmd("deferred")), [
      ["POST", "callback", 5, undefined],
      ["PATCH", "@original", undefined, SORRY],
    ]);
    assert.equal(errs.splice(0).length, 1);
    assert.deepEqual((await after(2, cmd("udeferred")))[1], ["PATCH", "@original", undefined, "Shown"]);
    assert.equal((await after(2, cmd("sent"))).length, 1, "already answered");
    assert.equal(errs.splice(0).length, 1);
    assert.deepEqual((await after(2, cmd("usent")))[1], ["POST", "tk", 64, "Shown"]);
    assert.deepEqual(await after(3, { custom_id: "upd", component_type: 2 }, { message: msg() }), [
      ["POST", "callback", 6, undefined],
      ["POST", "tk", 64, SORRY],
    ]);
    assert.equal(errs.splice(0).length, 1);
    assert.deepEqual(await after(5, { custom_id: "m", components: [] }), [["POST", "callback", 4, "Shown"]]);
    assert.deepEqual(await after(2, cmd("unknown")), []);
  },
  (q) => (q.url.endsWith("/callback") ? undefined : msg()),
);
run(
  "errors: a reply that fails",
  async ({ c, act, errs }) => {
    c.command({
      name: "a",
      description: "d",
      run() {
        throw new Error("first");
      },
    });
    c.command({
      name: "b",
      description: "d",
      run() {
        throw new A.UserError("x");
      },
    });
    await act(2, cmd("a"));
    assert.deepEqual(
      errs.splice(0).map((e) => e.message),
      ["first"],
    );
    await act(2, cmd("b"));
    assert.equal(errs.splice(0)[0].code, 10062);
  },
  () => ({ fail: 404, body: { code: 10062, message: "Unknown interaction" } }),
);
{
  const seen = [];
  run(
    "errors: errorReply",
    async ({ c, act, errs, reqs, last }) => {
      for (const [name, e] of [
        ["a", new Error("x")],
        ["b", new A.CooldownError(5000)],
        ["c", "text"],
        ["d", new Error("broken")],
      ])
        c.command({
          name,
          description: "d",
          run() {
            throw e;
          },
        });
      await act(2, cmd("a"));
      assert.deepEqual(last()[2].data.content, "en-US Error");
      assert.equal(last()[2].data.flags, undefined);
      errs.splice(0);
      const n = reqs().length;
      await act(2, cmd("b"));
      assert.equal(reqs().length, n, "nothing is shown");
      assert.equal(seen.at(-1).retryAfter, 5000);
      assert.ok(seen.at(-1) instanceof A.UserError && seen.at(-1) instanceof AypaError);
      await act(2, cmd("c"));
      assert.equal(errs.splice(0)[0].message, "text");
      await act(2, cmd("d"));
      assert.deepEqual(
        errs.splice(0).map((e) => e.message),
        ["broken", "in errorReply"],
      );
    },
    () => undefined,
    {
      errorReply(e, i) {
        seen.push(e);
        if (e.message === "broken") throw new Error("in errorReply");
        return e instanceof A.CooldownError ? null : { content: `${i.locale} ${e.name}`, ephemeral: false };
      },
    },
  );
}
run(
  "forums: tags, pins",
  async ({ c, last, g }) => {
    const f = c.channels.get(FORUM);
    assert.deepEqual(f.availableTags, [
      { id: "31", name: "Bug", moderated: true, emoji: "🐛" },
      { id: "32", name: "Own", moderated: false, emoji: "_:99" },
      { id: "33", name: "Plain", moderated: false, emoji: null },
    ]);
    await f.edit({ availableTags: [...f.availableTags, { name: "New", emoji: "<:x:123>" }], reason: "r" });
    assert.deepEqual(
      last(),
      [
        "PATCH",
        `/channels/${FORUM}`,
        { available_tags: [...TAGS, { name: "New", emoji_id: "123", emoji_name: null }] },
        "r",
      ],
      "existing tags are sent back unchanged",
    );
    const p = new Channel(c, thread("9", FORUM, { applied_tags: ["31"], flags: 2 | 64, owner_id: JOE }));
    assert.ok(p.pinned);
    assert.deepEqual(p.tagIds, ["31"]);
    assert.equal(p.ownerId, JOE);
    assert.ok(!p.archived && !p.locked && p.archivedAt === null);
    await p.edit({ tagIds: ["31", "33"], pinned: false });
    assert.deepEqual(last()[2], { applied_tags: ["31", "33"], flags: 64 });
    await new Channel(c, thread("9", FORUM)).edit({ pinned: true });
    assert.deepEqual(last()[2], { flags: 2 });
    await p.edit({ name: "n" });
    assert.deepEqual(last()[2], { name: "n" });
    await g.createChannel({ name: "f", type: "forum", availableTags: [{ name: "a", moderated: true }] });
    assert.deepEqual(last()[2], {
      name: "f",
      type: 15,
      available_tags: [{ name: "a", moderated: true, emoji_id: null, emoji_name: null }],
    });
  },
  () => ({ id: FORUM, type: 15 }),
);
run(
  "threads: lists and members",
  async ({ c, g, ch, reqs }) => {
    const [t] = await ch.fetchArchivedThreads({ limit: 5, before: new Date("2026-01-01") });
    assert.ok(t.archived);
    assert.equal(t.archivedAt.getUTCFullYear(), 2026);
    await ch.fetchArchivedThreads({ private: true });
    assert.equal((await g.fetchActiveThreads())[0].id, "9");
    await t.joinThread();
    await t.leaveThread();
    await t.addThreadMember(JOE);
    await t.removeThreadMember(JOE);
    const [m] = await t.fetchThreadMembers();
    assert.ok(m instanceof Member);
    assert.equal(m.id, JOE);
    assert.equal(m.guildId, G);
    const x = "/channels/9/thread-members";
    assert.deepEqual(
      reqs().map((r) => r.slice(0, 2)),
      [
        ["GET", `/channels/${CH}/threads/archived/public?limit=5&before=2026-01-01T00%3A00%3A00.000Z`],
        ["GET", `/channels/${CH}/threads/archived/private`],
        ["GET", `/guilds/${G}/threads/active`],
        ["PUT", `${x}/@me`],
        ["DELETE", `${x}/@me`],
        ["PUT", `${x}/${JOE}`],
        ["DELETE", `${x}/${JOE}`],
        ["GET", `${x}?with_member=true&limit=100`],
      ],
    );
  },
  (q) =>
    q.url.includes("/threads/")
      ? {
          threads: [
            thread("9", CH, {
              thread_metadata: {
                archived: true,
                locked: false,
                auto_archive_duration: 60,
                archive_timestamp: "2026-01-01T00:00:00Z",
              },
            }),
          ],
          members: [],
          has_more: false,
        }
      : q.method === "GET"
        ? [{ user_id: JOE, flags: 0, join_timestamp: "x", member: member(JOE) }]
        : undefined,
);
run("threads: events", async ({ c, log, push }) => {
  await push("THREAD_CREATE", thread("5", FORUM, { newly_created: true }));
  assert.equal(log[0][0], "threadCreate");
  assert.equal(log[0][1], c.channels.get("5"));
  await push("THREAD_CREATE", thread("6"));
  assert.equal(log.length, 1);
  assert.ok(c.channels.has("6"));
  await push("THREAD_UPDATE", thread("5", FORUM, { name: "new" }));
  assert.deepEqual([log[1][1].name, log[1][2].name], ["new", "t5"]);
  const meta = { ...thread("5").thread_metadata, archived: true };
  await push("THREAD_UPDATE", thread("5", FORUM, { thread_metadata: meta }));
  assert.ok(log[2][1].archived && !log[2][2].archived);
  assert.ok(!c.channels.has("5"));
  await push("THREAD_UPDATE", thread("5", FORUM));
  assert.equal(log[3][2], undefined);
  await push("THREAD_DELETE", { id: "5", guild_id: G, parent_id: FORUM, type: 11 });
  const { thread: t, ...rest } = log[4][1];
  assert.deepEqual(rest, { id: "5", guildId: G, parentId: FORUM });
  assert.equal(t.name, "t5");
  assert.ok(!c.channels.has("5"));
  await push("THREAD_DELETE", { id: "5", guild_id: G, parent_id: FORUM, type: 11 });
  assert.equal(log[5][1].thread, undefined);
});
const RULE = {
  id: "44",
  guild_id: G,
  name: "R",
  creator_id: JOE,
  event_type: 1,
  trigger_type: 1,
  trigger_metadata: { keyword_filter: ["a"], allow_list: ["b"] },
  actions: [{ type: 1, metadata: { custom_message: "hey" } }, { type: 2, metadata: { channel_id: CH } }, { type: 9 }],
  enabled: true,
  exempt_roles: [],
  exempt_channels: [],
};
run(
  "automod: rules",
  async ({ c, g, last, reqs }) => {
    const r = await g.createAutoModRule({
      name: "R",
      trigger: "keywords",
      keywords: ["a*"],
      patterns: ["x"],
      allow: ["b"],
      block: "No",
      alertChannelId: CH,
      timeoutMinutes: 1.5,
      exemptRoleIds: [R],
      exemptChannelIds: [CH],
      reason: "why",
    });
    assert.deepEqual(last(), [
      "POST",
      `/guilds/${G}/auto-moderation/rules`,
      {
        name: "R",
        trigger_type: 1,
        event_type: 1,
        trigger_metadata: { keyword_filter: ["a*"], regex_patterns: ["x"], allow_list: ["b"] },
        actions: [
          { type: 1, metadata: { custom_message: "No" } },
          { type: 2, metadata: { channel_id: CH } },
          { type: 3, metadata: { duration_seconds: 90 } },
        ],
        enabled: true,
        exempt_roles: [R],
        exempt_channels: [CH],
      },
      "why",
    ]);
    const body = async (o) => {
      await g.createAutoModRule({ name: "n", ...o });
      const { name, ...b } = last()[2];
      return b;
    };
    assert.deepEqual(await body({ trigger: "spam", enabled: false }), {
      trigger_type: 3,
      event_type: 1,
      actions: [{ type: 1 }],
      enabled: false,
    });
    assert.deepEqual(
      await body({ trigger: "presets", presets: ["slurs", "profanity"], block: false, alertChannelId: "5" }),
      {
        trigger_type: 4,
        event_type: 1,
        trigger_metadata: { presets: [3, 1] },
        actions: [{ type: 2, metadata: { channel_id: "5" } }],
        enabled: true,
      },
    );
    assert.deepEqual(await body({ trigger: "mentions", mentionLimit: 5, raidProtection: true }), {
      trigger_type: 5,
      event_type: 1,
      trigger_metadata: { mention_total_limit: 5, mention_raid_protection_enabled: true },
      actions: [{ type: 1 }],
      enabled: true,
    });
    assert.deepEqual(await body({ trigger: "profile", keywords: ["x"] }), {
      trigger_type: 6,
      event_type: 2,
      trigger_metadata: { keyword_filter: ["x"] },
      actions: [{ type: 4 }],
      enabled: true,
    });
    await assert.rejects(body({ trigger: "profile", block: "x" }), /profiles/);
    await assert.rejects(body({ trigger: "nope" }), /Unknown AutoMod trigger/);
    await assert.rejects(body({ trigger: "presets", presets: ["x"] }), /Unknown AutoMod preset/);
    assert.deepEqual(
      [r.id, r.name, r.trigger, r.enabled, r.creatorId, r.guildId],
      ["44", "R", "keywords", true, JOE, G],
    );
    const u = `/guilds/${G}/auto-moderation/rules/44`;
    await r.edit({ enabled: false });
    assert.deepEqual(last().slice(0, 3), ["PATCH", u, { enabled: false }]);
    await r.edit({ keywords: ["z"], alertChannelId: null, reason: "q" });
    assert.deepEqual(last(), [
      "PATCH",
      u,
      {
        trigger_metadata: { keyword_filter: ["z"], allow_list: ["b"] },
        actions: [{ type: 1, metadata: { custom_message: "hey" } }, { type: 9 }],
      },
      "q",
    ]);
    await r.edit({ timeoutMinutes: 1, block: true });
    assert.deepEqual(last()[2].actions, [
      { type: 1 },
      { type: 2, metadata: { channel_id: CH } },
      { type: 9 },
      { type: 3, metadata: { duration_seconds: 60 } },
    ]);
    assert.equal((await g.fetchAutoModRules()).length, 1);
    await r.delete("d");
    assert.deepEqual(last(), ["DELETE", u, undefined, "d"]);
    assert.ok(!inspect(r).includes("Client"));
  },
  (q) => (q.method === "GET" ? [RULE] : q.method === "DELETE" ? undefined : RULE),
);
run("automod: event", async ({ log, push }) => {
  await push("AUTO_MODERATION_ACTION_EXECUTION", {
    guild_id: G,
    action: { type: 1 },
    rule_id: "44",
    rule_trigger_type: 1,
    user_id: JOE,
    channel_id: CH,
    content: "bad",
    matched_keyword: "b*",
    matched_content: "bad",
  });
  await push("AUTO_MODERATION_ACTION_EXECUTION", {
    guild_id: G,
    action: { type: 77 },
    rule_id: "44",
    rule_trigger_type: 88,
    user_id: JOE,
    matched_keyword: null,
  });
  assert.deepEqual(
    log.map((l) => l[1]),
    [
      {
        guildId: G,
        ruleId: "44",
        userId: JOE,
        type: "block",
        trigger: "keywords",
        channelId: CH,
        messageId: null,
        content: "bad",
        keyword: "b*",
      },
      {
        guildId: G,
        ruleId: "44",
        userId: JOE,
        type: null,
        trigger: null,
        channelId: null,
        messageId: null,
        content: "",
        keyword: null,
      },
    ],
  );
});
run(
  "small additions",
  async ({ c, ch, last }) => {
    await ch.sendTyping();
    assert.deepEqual(last().slice(0, 3), ["POST", `/channels/${CH}/typing`, undefined]);
    assert.ok((await new Message(c, msg()).publish()) instanceof Message);
    assert.deepEqual(last().slice(0, 3), ["POST", `/channels/${CH}/messages/${M}/crosspost`, undefined]);
    await assert.rejects(new Client("t", { intents: [] }).waitFor("autoModAction"), /autoModerationExecution/);
    await assert.rejects(new Client("t", { intents: [] }).waitFor("threadCreate"), /guilds intent/);
  },
  (q) => (q.url.endsWith("/typing") ? undefined : msg()),
);
{
  const ids = Array.from({ length: 450 }, (_, i) => String(800000000000000000n + BigInt(i)));
  let n = 0;
  run(
    "banMany",
    async ({ g, reqs }) => {
      assert.deepEqual(await g.banMany([]), { banned: [], failed: [] });
      assert.equal(reqs().length, 0);
      const r = await g.banMany([...ids, ids[0]], { deleteMessageDays: 1, reason: "raid" });
      assert.deepEqual(r.failed, [ids[0], ...ids.slice(200, 400)]);
      assert.equal(r.banned.length, 249);
      assert.deepEqual(
        reqs().map((q) => q[2].user_ids.length),
        [200, 200, 50],
      );
      assert.equal(reqs()[0][2].delete_message_seconds, 86400);
      assert.equal(reqs()[0][3], "raid");
      await assert.rejects(g.banMany(["1"]), { code: 50013 });
    },
    (q) => {
      const { user_ids: u } = JSON.parse(q.body);
      n++;
      return n === 2
        ? { fail: 400, body: { code: 500000, message: "Failed to ban users" } }
        : n === 4
          ? { fail: 403, body: { code: 50013, message: "x" } }
          : { banned_users: n === 1 ? u.slice(1) : u, failed_users: n === 1 ? [u[0]] : [] };
    },
  );
}
run(
  "bot emojis",
  async ({ c, last }) => {
    const [e] = await c.fetchEmojis();
    assert.equal(last()[1], "/applications/77/emojis");
    assert.equal(`${e}`, "<a:one:41>");
    assert.ok(e instanceof A.AppEmoji && !(e instanceof A.Emoji));
    const n = await c.createEmoji({ name: "two", image: PNG });
    assert.deepEqual(last().slice(0, 3), [
      "POST",
      "/applications/77/emojis",
      { name: "two", image: "data:image/png;base64,iQE=" },
    ]);
    assert.ok((await n.edit({ name: "x" })) instanceof A.AppEmoji);
    assert.deepEqual(last().slice(0, 3), ["PATCH", "/applications/77/emojis/41", { name: "x" }]);
    await n.delete();
    assert.deepEqual(last().slice(0, 2), ["DELETE", "/applications/77/emojis/41"]);
    assert.match(e.url, /41\.gif/);
    assert.ok(!inspect(e).includes("Client"));
  },
  (q) =>
    q.method === "GET"
      ? { items: [{ id: "41", name: "one", animated: true }] }
      : q.method === "DELETE"
        ? undefined
        : { id: "41", name: "one", animated: true },
);
run(
  "errors: a custom reply that Discord refuses is reported",
  async ({ c, act, errs }) => {
    c.command({
      name: "a",
      description: "d",
      run() {
        throw new Error("first");
      },
    });
    await act(2, cmd("a"));
    assert.deepEqual(
      errs.splice(0).map((e) => e.code ?? e.message),
      ["first", 50035],
    );
  },
  () => ({ fail: 400, body: { code: 50035, message: "Invalid Form Body" } }),
  { errorReply: () => ({ content: "x".repeat(5000) }) },
);
