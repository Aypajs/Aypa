import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import * as A from "../dist/index.js";
import { fake, until } from "./fake.js";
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
      await push("INTERACTION_CREATE", raw(...a));
      await new Promise((r) => setTimeout(r, 60));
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

const locs = { with_localizations: true };
/** What Discord sends back for a command: defaults filled in, empty things left out or null, other key order. */
const stored = (list, guild) =>
  list.map((c, n) => {
    const opt = (o) => {
      const r = { ...o };
      for (const k of ["required", "autocomplete"]) if (!r[k]) delete r[k];
      if (r.options) r.options.length ? (r.options = r.options.map(opt)) : delete r.options;
      if (r.choices)
        r.choices = r.choices.map((x) => ({
          value: x.value,
          name: x.name,
          name_localizations: x.name_localizations ?? null,
        }));
      if (r.channel_types) r.channel_types = [...r.channel_types].reverse();
      return { ...r, name_localizations: r.name_localizations ?? null };
    };
    const b = opt(c);
    return {
      version: "9",
      application_id: "77",
      id: String(100 + n),
      ...(guild
        ? { guild_id: G, contexts: null, integration_types: [0] }
        : { contexts: [...c.contexts].reverse(), integration_types: c.integration_types, dm_permission: true }),
      default_permission: true,
      future_field: 1,
      ...b,
      description: c.description ?? "",
      ...(guild ? {} : { contexts: [...c.contexts].reverse() }),
    };
  });
let SAVED;
const discord = (q) => {
  if (!q.url.includes("/commands")) return cb(q);
  const guild = q.url.includes("/guilds/");
  if (q.method === "PUT")
    SAVED = [
      ...stored(
        JSON.parse(q.body).filter((x) => x.type !== 4),
        guild,
      ),
      ...JSON.parse(q.body).filter((x) => x.type === 4),
    ];
  return SAVED;
};
const puts = (r) => r.filter((x) => x[0] === "PUT").length;
const off = { offline: true };
const define = (c, change = {}) => {
  c.command({
    name: "a",
    description: "A",
    nameTranslations: { de: "ä", fr: "à" },
    defaultMemberPermissions: ["BanMembers"],
    options: {
      n: { type: "integer", description: "n", min: 0, max: 5, required: true },
      s: {
        type: "string",
        description: "s",
        choices: ["x", { name: "Y", value: "y", nameTranslations: { de: "Yy" } }],
      },
      q: { type: "string", description: "q", autocomplete: () => [] },
      ch: { type: "channel", description: "c", channelTypes: ["voice", "stage"] },
      f: { type: "attachment", description: "f", fileTypes: ["image", ".pdf"] },
    },
    run() {},
    ...change,
  });
  c.command({ name: "tag add", description: "add", guildOnly: true, run() {} });
  c.command({ name: "tag x y", description: "xy", guildOnly: true, run() {} });
  c.command({ type: "user", name: "Info", userInstall: true, run() {} });
};
run(
  "sync: only sends changes",
  async ({ c, s, reqs, last }) => {
    SAVED = [];
    define(c);
    assert.equal(await c.syncCommands(), true);
    assert.equal(last()[0], "PUT");
    assert.equal(reqs()[0][1], "/applications/77/commands?with_localizations=true");
    assert.deepEqual(
      last()[2].map((x) => [x.contexts, x.integration_types]),
      [
        [[0, 1], [0]],
        [[0], [0]],
        [
          [0, 1, 2],
          [0, 1],
        ],
      ],
    );
    assert.deepEqual(last()[2][0].options[3].channel_types, [2, 13]);
    assert.equal(await c.syncCommands(), false);
    assert.equal(puts(reqs()), 1);
    for (const change of [
      { description: "B" },
      { nsfw: true },
      { userInstall: true },
      { guildOnly: true },
      { defaultMemberPermissions: 0n },
      { defaultMemberPermissions: undefined },
      { nameTranslations: { de: "ä" } },
      { nameTranslations: undefined },
      { options: {} },
      { options: { n: { type: "integer", description: "n", max: 5, required: true } } },
    ]) {
      const d = new Client("t", { intents: [], rest: { baseURL: s.base, retries: 0 } });
      define(d, change);
      const before = SAVED;
      assert.equal(await d.syncCommands(), true, JSON.stringify(Object.keys(change)));
      assert.equal(await d.syncCommands(), false, "again " + Object.keys(change));
      SAVED = before;
    }
    c.command({ name: "new", description: "n", run() {} });
    assert.equal(await c.syncCommands(), true);
    SAVED = [...SAVED, { id: "9", type: 1, name: "old", description: "gone" }];
    assert.equal(await c.syncCommands(), true);
    assert.equal(SAVED.length, 4);
    await assert.rejects(new Client("t", { intents: [] }).syncCommands(), /no commands/);
  },
  discord,
  off,
);
run(
  "sync: one server, other order, Activity command",
  async ({ c, reqs, last }) => {
    SAVED = [];
    define(c);
    assert.equal(await c.syncCommands({ guildId: G }), true);
    assert.ok(!("contexts" in last()[2][0]));
    SAVED.reverse();
    assert.equal(await c.syncCommands({ guildId: G }), false);
    SAVED = [{ id: "5", type: 4, name: "launch", description: "", handler: 2 }];
    assert.equal(await c.syncCommands(), true);
    assert.deepEqual(last()[2].at(-1), { id: "5", type: 4, name: "launch", description: "", handler: 2 });
    assert.equal(await c.syncCommands(), false);

    // An empty ID must not remove the commands of all servers.
    const sent = reqs().length;
    await assert.rejects(c.clearCommands({ guildId: undefined }), /"guildId" is empty/);
    await assert.rejects(c.clearCommands({ guildId: "" }), /"guildId" is empty/);
    assert.equal(reqs().length, sent);
    // Discord refuses a list without the command of the Activity.
    assert.equal(await c.clearCommands(), true);
    assert.deepEqual(last()[2], [{ id: "5", type: 4, name: "launch", description: "", handler: 2 }]);
    assert.equal(await c.clearCommands(), false);
    SAVED = [{ id: "6", type: 1, name: "old", description: "x" }];
    assert.equal(await c.clearCommands({ guildId: G }), true);
    assert.deepEqual(last().slice(0, 3), ["PUT", `/applications/77/guilds/${G}/commands`, []]);
    // A reload syncs again only where the commands still are.
    const before = puts(reqs());
    await c.syncAgain();
    assert.equal(puts(reqs()), before);
  },
  discord,
  off,
);
run(
  "command mentions",
  async ({ c, reqs }) => {
    const tag = {
      id: "8",
      type: 1,
      name: "tag",
      options: [
        { type: 1, name: "add", options: [{ type: 3, name: "x" }] },
        { type: 2, name: "g", options: [{ type: 1, name: "h" }] },
      ],
    };
    SAVED = [{ id: "7", type: 2, name: "tag" }, tag];
    assert.equal(await c.mentionCommand("tag add"), "</tag add:8>");
    assert.equal(await c.mentionCommand("tag g h"), "</tag g h:8>");
    assert.equal(reqs().length, 1, "remembered");
    for (const bad of ["nope", "tag", "tag nope", "tag g", "tag add x"])
      await assert.rejects(c.mentionCommand(bad), /no slash command .* pass its guildId/);
    SAVED = [tag, { id: "9", type: 1, name: "later" }];
    assert.equal(await c.mentionCommand("later"), "</later:9>");
    await assert.rejects(c.mentionCommand("x", { guildId: G }), /for this server/);
    assert.equal(await c.mentionCommand("later", { guildId: G }), "</later:9>");
    c.command({ name: "tag", description: "d", run() {} });
    await c.syncCommands();
    assert.equal(await c.mentionCommand("tag"), "</tag:100>");
  },
  discord,
  off,
);
let PAUSED = null;
run(
  "raids and cleaning",
  async ({ g, c, push, last, reqs }) => {
    const near = (iso, h) => assert.ok(Math.abs(new Date(iso) - Date.now() - h * 36e5) < 5000, iso);
    await g.pause({ invites: 2 });
    assert.deepEqual(last().slice(0, 2), ["PUT", `/guilds/${G}/incident-actions`]);
    near(last()[2].invites_disabled_until, 2);
    assert.equal(last()[2].dms_disabled_until, null);
    await g.pause({ directMessages: 24 });
    near(last()[2].invites_disabled_until, 2);
    near(last()[2].dms_disabled_until, 24);
    let k = reqs().length;
    await g.pause({ invites: 0, directMessages: 0 });
    assert.equal(reqs().length, k + 1);
    assert.deepEqual(last()[2], { invites_disabled_until: null, dms_disabled_until: null });
    const soon = new Date(Date.now() + 36e5).toISOString();
    await push("GUILD_UPDATE", {
      ...guild(),
      incidents_data: { invites_disabled_until: soon, dms_disabled_until: "2020-01-01T00:00:00Z" },
    });
    const h = c.guilds.get(G);
    assert.equal(h.invitesPausedUntil.toISOString(), soon);
    assert.equal(h.directMessagesPausedUntil, null);
    await assert.rejects(g.pause({ invites: 25, directMessages: 0 }), /up to 24/);
    const n = reqs().length;
    for (const invites of [25, -1, NaN])
      await assert.rejects(g.pause({ invites, directMessages: 0 }), /up to 24 hours/);
    for (const days of [0, 31, 1.5, undefined]) {
      await assert.rejects(g.countInactiveMembers({ days }), /1 to 30/);
      await assert.rejects(g.removeInactiveMembers({ days }), /1 to 30/);
    }
    assert.equal(reqs().length, n);
    assert.equal(await g.countInactiveMembers({ days: 7 }), 240);
    assert.equal(last()[1], `/guilds/${G}/prune?days=7`);
    await g.countInactiveMembers({ days: 7, roleIds: [R1, R2] });
    assert.match(decodeURIComponent(last()[1]), new RegExp(`include_roles=${R1},${R2}$`));
    await g.removeInactiveMembers({ days: 30, roleIds: [R1], reason: "r" });
    assert.deepEqual(last().slice(0, 4), [
      "POST",
      `/guilds/${G}/prune`,
      { days: 30, include_roles: [R1], compute_prune_count: false },
      "r",
    ]);
    const m = await g.fetchRoleMemberCounts();
    assert.equal(m.get(R1), 3);
  },
  (q) =>
    q.url === `/guilds/${G}`
      ? { ...guild(), incidents_data: PAUSED }
      : q.url.includes("incident")
        ? (PAUSED = JSON.parse(q.body))
        : q.url.includes("prune")
          ? { pruned: q.method === "GET" ? 240 : null }
          : q.url.includes("member-counts")
            ? { [R1]: 3 }
            : {},
);
let CHS;
const chan = (id, position, o = {}) => ({ id, type: 0, position, parent_id: null, guild_id: G, name: "c" + id, ...o }),
  CAT = { parent_id: "90" };
run(
  "channel order",
  async ({ c, last, reqs }) => {
    const at = (id) =>
      new A.Channel(
        c,
        CHS.find((x) => x.id === id),
      );
    CHS = [
      chan("90", 0, { type: 4 }),
      chan("91", 1, { type: 4 }),
      chan("1", 0, CAT),
      chan("2", 1, CAT),
      chan("3", 2, CAT),
      chan("4", 3),
      chan("5", 0, { type: 2, ...CAT }),
      chan("6", 1, { type: 13, ...CAT }),
    ];
    await at("3").moveAbove("1", "why");
    assert.deepEqual(last().slice(0, 4), [
      "PATCH",
      `/guilds/${G}/channels`,
      [
        { id: "3", position: 0 },
        { id: "1", position: 1 },
        { id: "2", position: 2 },
      ],
      "why",
    ]);
    await at("1").moveBelow("2");
    assert.deepEqual(last()[2], [
      { id: "2", position: 0 },
      { id: "1", position: 1 },
    ]);
    await at("91").moveAbove("90");
    assert.deepEqual(last()[2], [
      { id: "91", position: 0 },
      { id: "90", position: 1 },
    ]);
    await at("6").moveAbove("5");
    assert.deepEqual(last()[2], [
      { id: "6", position: 0 },
      { id: "5", position: 1 },
    ]);
    await at("4").moveBelow("1");
    assert.deepEqual(last()[2], [
      { id: "4", position: 1, parent_id: "90" },
      { id: "2", position: 2 },
      { id: "3", position: 3 },
    ]);
    await at("4").moveBelow("3");
    assert.deepEqual(last()[2], [{ id: "4", parent_id: "90" }], "position already fits");
    await at("1").moveAbove("4");
    assert.deepEqual(last()[2], [
      { id: "1", position: 3, parent_id: null },
      { id: "4", position: 4 },
    ]);
    const n = reqs().length;
    await at("1").moveAbove("2");
    assert.equal(reqs().length, n + 1, "already there");
    await assert.rejects(at("1").moveAbove("5"), /separately/);
    await assert.rejects(at("1").moveAbove("90"), /separately/);
    await assert.rejects(at("1").moveAbove("1"), /no other channel/);
    await assert.rejects(new A.Channel(c, chan("8", 0, { type: 11 })).moveAbove("1"), /Only channels in a server/);
    await assert.rejects(new A.Channel(c, chan("77", 0)).moveAbove("1"), /was deleted/);
    CHS = [chan("10", 0), chan("9", 0), chan("11", 5)];
    await at("10").moveAbove("9");
    assert.deepEqual(last()[2], [{ id: "9", position: 1 }], "the lower ID comes first when positions repeat");
  },
  (q) => (q.method === "GET" ? CHS : undefined),
);
run(
  "channel order with hidden channels",
  async ({ c, push, last }) => {
    await push("CHANNEL_CREATE", chan("20", 1, { flags: 1 << 17, name: "___hidden___" }));
    CHS = [chan("21", 0), chan("22", 2)];
    await new A.Channel(c, CHS[1]).moveAbove("21");
    assert.deepEqual(last()[2], [
      { id: "22", position: 0 },
      { id: "21", position: 1 },
      { id: "20", position: 2 },
    ]);
  },
  (q) => (q.method === "GET" ? CHS : undefined),
);
run(
  "server settings",
  async ({ g, last, c }) => {
    const e = await g.edit({
      name: "N",
      icon: PNG,
      banner: null,
      inviteBackground: GIF,
      verificationLevel: "high",
      mediaFilter: "everyone",
      notifications: "mentions",
      afkChannelId: VC,
      afkMinutes: 5,
      rulesChannelId: CH,
      updatesChannelId: CH,
      alertsChannelId: null,
      locale: "de",
      reason: "r",
    });
    const { icon, splash, ...b } = last()[2];
    assert.match(icon, /^data:image\/png/);
    assert.match(splash, /^data:image\/gif/);
    assert.deepEqual(b, {
      name: "N",
      banner: null,
      verification_level: 3,
      explicit_content_filter: 2,
      default_message_notifications: 1,
      afk_channel_id: VC,
      afk_timeout: 300,
      rules_channel_id: CH,
      public_updates_channel_id: CH,
      safety_alerts_channel_id: null,
      preferred_locale: "de",
    });
    assert.equal(last()[3], "r");
    assert.equal(e.verificationLevel, "high");
    assert.match(e.bannerURL, /banners\/9.*\/a_b\.gif$/);
    assert.equal(g.bannerURL ?? null, null);
    assert.ok(g.createdAt instanceof Date);
    await g.edit({ verificationLevel: "none", notifications: "all", mediaFilter: "off" });
    assert.deepEqual(last()[2], {
      verification_level: 0,
      explicit_content_filter: 0,
      default_message_notifications: 0,
    });
    await assert.rejects(g.edit({ verificationLevel: "max" }), /"verificationLevel" has to be one of none, low/);
    await g.createChannel({ name: "v", type: "voice" });
    assert.equal(last()[2].type, 2);
    await assert.rejects(g.createChannel({ name: "v", type: 2 }), /Unknown channel type "2"/);
    assert.deepEqual(
      [c.channels.get(CH).type, c.channels.get(VC).type, new A.Channel(c, { id: "1", type: 99 }).type],
      ["text", "stage", null],
    );
    const v = new A.Channel(c, { id: "1", type: 2, user_limit: 5, rate_limit_per_user: 9 });
    assert.deepEqual([v.userLimit, v.slowmode], [5, 9]);
  },
  (q) => ({ ...guild(), verification_level: 3, banner: "a_b" }),
);
run(
  "bot profile",
  async ({ c, g, last, reqs }) => {
    const m = await g.editBotProfile({ nickname: "Nick", avatar: PNG, banner: null, bio: "Hi", reason: "r" });
    assert.ok(m instanceof A.Member);
    assert.deepEqual(
      [last()[0], last()[1], last()[2].nick, last()[2].banner, last()[2].bio, last()[3]],
      ["PATCH", `/guilds/${G}/members/@me`, "Nick", null, "Hi", "r"],
    );
    assert.match(last()[2].avatar, /^data:image\/png/);
    const u = await c.editProfile({ username: "New", avatar: null });
    assert.deepEqual(last()[2], { username: "New", avatar: null });
    assert.equal(c.user, u);
    assert.ok(u.createdAt instanceof Date);
    const n = reqs().length;
    await c.editProfile({ bio: "About" });
    assert.equal(reqs().length, n + 1);
    assert.deepEqual(last().slice(0, 2), ["GET", "/users/@me"]);
  },
  (q) => (q.url.includes("/members/@me") ? member(BOT) : user(BOT)),
);
run(
  "welcome screen",
  async ({ g, last }) => {
    const w = await g.fetchWelcomeScreen();
    assert.deepEqual(w, {
      description: null,
      channels: [
        { id: "1", description: "a", emoji: "👋" },
        { id: "2", description: "b", emoji: "x:5" },
        { id: "3", description: "c", emoji: null },
      ],
    });
    await g.editWelcomeScreen({ ...w, enabled: true, reason: "r" });
    assert.deepEqual(last().slice(0, 4), ["PATCH", `/guilds/${G}/welcome-screen`, { enabled: true, ...WS }, "r"]);
    await g.editWelcomeScreen({ enabled: false });
    assert.deepEqual(last()[2], { enabled: false });
  },
  () => WS,
);
const WS = {
  description: null,
  welcome_channels: [
    { channel_id: "1", description: "a", emoji_id: null, emoji_name: "👋" },
    { channel_id: "2", description: "b", emoji_id: "5", emoji_name: "x" },
    { channel_id: "3", description: "c", emoji_id: null, emoji_name: null },
  ],
};
const OB = {
  guild_id: G,
  enabled: true,
  mode: 0,
  default_channel_ids: [CH],
  prompts: [
    {
      id: "1",
      type: 1,
      title: "Q",
      single_select: true,
      required: true,
      in_onboarding: false,
      options: [
        {
          id: "2",
          title: "A",
          description: null,
          emoji: { id: null, name: "👍", animated: false },
          role_ids: [R1],
          channel_ids: [],
        },
        {
          id: "3",
          title: "B",
          description: "b",
          emoji: { id: "5", name: "x", animated: true },
          role_ids: [],
          channel_ids: [CH],
        },
        {
          id: "4",
          title: "C",
          description: null,
          emoji: { id: null, name: null, animated: false },
          role_ids: [],
          channel_ids: [CH],
        },
      ],
    },
  ],
};
run(
  "onboarding",
  async ({ g, last }) => {
    const o = await g.fetchOnboarding();
    assert.deepEqual(
      o.questions[0].answers.map((a) => a.emoji),
      ["👍", "a:x:5", null],
    );
    assert.deepEqual(
      [o.questions[0].multiple, o.questions[0].dropdown, o.questions[0].onJoin, o.questions[0].required],
      [false, true, false, true],
    );
    await g.editOnboarding({
      ...o,
      questions: [
        ...o.questions,
        { title: "New", answers: [{ title: "Yes", roleIds: [R2] }] },
        { title: "New 2", answers: [] },
      ],
      countAnswers: true,
      reason: "r",
    });
    const [m, url, b, why] = last();
    assert.deepEqual(
      [m, url, why, b.mode, b.enabled, b.default_channel_ids],
      ["PUT", `/guilds/${G}/onboarding`, "r", 1, true, [CH]],
    );
    const { options: _, ...p } = b.prompts[0],
      { options: __, ...q } = OB.prompts[0];
    assert.deepEqual(p, q);
    assert.deepEqual(b.prompts[0].options[1], {
      id: "3",
      title: "B",
      description: "b",
      emoji_id: "5",
      emoji_name: "x",
      emoji_animated: true,
      role_ids: [],
      channel_ids: [CH],
    });
    assert.notEqual(b.prompts[1].id, b.prompts[2].id);
    assert.match(b.prompts[1].id, /^\d{18,}$/);
    assert.deepEqual(b.prompts[1].options, [{ title: "Yes", role_ids: [R2], channel_ids: [] }]);
    assert.deepEqual(
      [b.prompts[1].type, b.prompts[1].single_select, b.prompts[1].in_onboarding, b.prompts[1].required],
      [0, true, true, false],
    );
    await g.editOnboarding({ enabled: false });
    assert.deepEqual(last()[2], { enabled: false });
  },
  () => OB,
);

run(
  "welcome screen that was never set up",
  async ({ g }) => {
    assert.deepEqual(await g.fetchWelcomeScreen(), { description: null, channels: [] });
  },
  () => ({ fail: 404, body: { code: 10069, message: "Unknown Guild Welcome Screen" } }),
);
run(
  "welcome screen keeps other errors",
  async ({ g }) => {
    await assert.rejects(g.fetchWelcomeScreen(), /Missing Permissions/);
  },
  () => ({ fail: 403, body: { code: 50013, message: "Missing Permissions" } }),
);
