import test from "node:test";
import assert from "node:assert/strict";
import { inspect } from "node:util";
import { AuditLogEvent } from "discord-api-types/v10";
import {
  AuditLogActions,
  Client,
  Channel,
  Emoji,
  Guild,
  Invite,
  Member,
  Message,
  ScheduledEvent,
  User,
  VoiceState,
  Webhook,
} from "../dist/index.js";
import { fake } from "./fake.js";
const G = "900000000000000001",
  CH = "600000000000000001",
  VC = "600000000000000002",
  STAGE = "600000000000000003",
  JOE = "800000000000000003",
  ANN = "800000000000000004",
  M = "500000000000000001",
  PNG = new Uint8Array([0x89, 1]);
const user = (id) => ({ id, username: "u" + id.at(-1), global_name: null, discriminator: "0", avatar: null });
const member = (id) => ({
  user: user(id),
  nick: null,
  avatar: null,
  roles: [],
  joined_at: "2024-01-01T00:00:00.000Z",
  flags: 0,
});
const voice = (id, channel_id, o = {}) => ({
  user_id: id,
  channel_id,
  session_id: "s",
  deaf: false,
  mute: false,
  self_deaf: false,
  self_mute: false,
  self_video: false,
  suppress: false,
  request_to_speak_timestamp: null,
  ...o,
});
const emoji = (id, name, o = {}) => ({ id, name, animated: false, roles: [], ...o });
const guild = (o = {}) => ({
  id: G,
  name: "Home",
  icon: null,
  owner_id: JOE,
  description: null,
  features: [],
  emojis: [emoji("41", "one")],
  roles: [{ id: G, name: "@everyone", permissions: "0", position: 0 }],
  member_count: 2,
  members: [member(JOE)],
  presences: [],
  voice_states: [voice(JOE, VC)],
  stage_instances: [],
  guild_scheduled_events: [],
  channels: [
    { id: CH, type: 0, name: "general" },
    { id: VC, type: 2, name: "Voice" },
    { id: STAGE, type: 13 },
  ],
  threads: [],
  ...o,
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
const EVENTS = [
  "voiceChange",
  "pollVoteAdd",
  "pollVoteRemove",
  "inviteCreate",
  "inviteDelete",
  "emojisUpdate",
  "scheduledEventCreate",
  "scheduledEventUpdate",
  "scheduledEventDelete",
  "auditLogEntry",
  "guildUpdate",
];
const ALL = [
  "guilds",
  "guildVoiceStates",
  "guildExpressions",
  "guildInvites",
  "guildScheduledEvents",
  "guildModeration",
  "guildMessagePolls",
];
const run = (name, fn, answer = () => ({}), opts = {}) =>
  test(name, { timeout: 9000 }, async () => {
    const s = await fake(
      (q, send) => {
        const a = answer(q);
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
    const c = new Client("tok", { intents: ALL, rest: { baseURL: s.base, retries: 0 }, ...opts });
    const log = [],
      errs = [];
    c.on("error", (e) => errs.push(e));
    for (const e of EVENTS) c.on(e, (...a) => log.push([e, ...a]));
    let seq = 10;
    const push = async (t, d) => {
      const got = new Promise((r) => c.once("raw", r));
      s.conns.at(-1).send(0, d, seq++, t);
      await got;
      await new Promise(setImmediate);
    };
    const reqs = () =>
      s.requests
        .filter((r) => r.url !== "/gateway/bot")
        .map((r) => [r.method, r.url, r.body ? JSON.parse(r.body) : undefined, r.headers["x-audit-log-reason"]]);
    try {
      await c.connect();
      await fn({ s, c, log, push, reqs, last: () => reqs().at(-1), g: c.guilds.get(G), ch: c.channels.get(CH) });
      assert.deepEqual(errs, []);
    } finally {
      c.close();
      s.close();
    }
  });

run("voice: loaded, joined, moved, muted, left", async ({ c, log, push }) => {
  const g = () => c.guilds.get(G),
    vc = c.channels.get(VC);
  assert.deepEqual(vc.voiceStates.map(String), [`<@${JOE}>`]);
  assert.ok(!("voice_states" in g().raw));
  assert.deepEqual(c.channels.get(CH).voiceStates, []);
  await push("VOICE_STATE_UPDATE", voice(ANN, VC, { guild_id: G, member: member(ANN) }));
  let x = log[0][1];
  assert.equal(x.before, null);
  assert.equal(x.after.channel, vc);
  assert.ok(x.member instanceof Member);
  assert.equal(x.member.voice, x.after);
  assert.equal(vc.voiceStates.length, 2);
  assert.ok(!("member" in x.after.raw));
  assert.ok(!inspect(x.after).includes("Client"));
  await push(
    "VOICE_STATE_UPDATE",
    voice(ANN, STAGE, { guild_id: G, member: member(ANN), mute: true, self_stream: true }),
  );
  x = log[1][1];
  assert.equal(x.before.channelId, VC);
  assert.equal(x.after.channelId, STAGE);
  assert.ok(x.after.muted && x.after.streaming && !x.after.camera && !x.after.selfMuted);
  const { voice_states, channels, threads, members, ...plain } = guild({ name: "New" });
  await push("GUILD_UPDATE", plain);
  assert.equal(g().name, "New");
  assert.equal(g().voiceStates.size, 2, "kept when the server is edited");
  await push("VOICE_STATE_UPDATE", voice(ANN, null, { guild_id: G, member: member(ANN) }));
  x = log.at(-1)[1];
  assert.equal(x.before.channelId, STAGE);
  assert.equal(x.after, null);
  assert.equal(x.member.voice, null);
  assert.equal(g().voiceStates.size, 1);
  await push("VOICE_STATE_UPDATE", voice(ANN, null, {}));
  assert.equal(log.filter((l) => l[0] === "voiceChange").length, 3, "calls outside servers are ignored");
});
run(
  "voice: without the cache, before is unknown",
  async ({ log, push }) => {
    await push("VOICE_STATE_UPDATE", voice(ANN, VC, { guild_id: G }));
    assert.equal(log[0][1].before, undefined);
    assert.equal(log[0][1].after.channelId, VC);
    assert.equal(log[0][1].member, null);
  },
  undefined,
  { cache: false },
);
run(
  "voice: nothing is kept without the intent",
  async ({ g }) => {
    assert.equal(g.voiceStates.size, 0);
  },
  undefined,
  { intents: ["guilds"] },
);
run(
  "voice: actions",
  async ({ g, reqs }) => {
    const v = await g.fetchVoiceState(ANN);
    assert.ok(v instanceof VoiceState);
    assert.ok(!("member" in v.raw));
    await v.moveTo(STAGE, "r");
    await v.disconnect();
    await v.setMuted(true);
    await v.setDeafened(false, "d");
    const u = `/guilds/${G}/members/${ANN}`;
    assert.deepEqual(reqs(), [
      ["GET", `/guilds/${G}/voice-states/${ANN}`, undefined, undefined],
      ["PATCH", u, { channel_id: STAGE }, "r"],
      ["PATCH", u, { channel_id: null }, undefined],
      ["PATCH", u, { mute: true }, undefined],
      ["PATCH", u, { deaf: false }, "d"],
    ]);
  },
  (q) => (q.method === "GET" ? voice(ANN, VC, { member: member(ANN) }) : member(ANN)),
);
const people = Array.from({ length: 2300 }, (_, i) => member(String(800000000000000000n + BigInt(i))));
run(
  "members: pages and search",
  async ({ g, reqs }) => {
    assert.equal((await g.fetchMembers()).length, 1000);
    assert.equal((await g.fetchMembers({ limit: 5, after: people[9].user.id }))[0].id, people[10].user.id);
    const all = await g.fetchMembers({ limit: Infinity });
    assert.equal(all.length, 2300);
    assert.equal(new Set(all.map((m) => m.id)).size, 2300);
    assert.equal((await g.fetchMembers({ limit: 1500 })).length, 1500);
    assert.deepEqual(await g.fetchMembers({ limit: 0 }), []);
    assert.deepEqual(
      reqs().map((r) => new URL("http://x" + r[1]).searchParams.get("limit")),
      ["1000", "5", "1000", "1000", "1000", "1000", "500"],
    );
    assert.ok((await g.searchMembers("a&b"))[0] instanceof Member);
    assert.equal(reqs().at(-1)[1], `/guilds/${G}/members/search?query=a%26b&limit=100`);
  },
  (q) => {
    const p = new URL("http://x" + q.url).searchParams,
      after = p.get("after");
    const from = after ? people.findIndex((m) => m.user.id === after) + 1 : 0;
    return people.slice(from, from + Number(p.get("limit")));
  },
);
run(
  "polls",
  async ({ c, ch, log, push, reqs, last }) => {
    await ch.send({
      poll: {
        question: "Q?",
        answers: ["A", { text: "B", emoji: "👍" }, { text: "C", emoji: "<:x:123>" }],
        hours: 2,
        multiple: true,
      },
    });
    assert.deepEqual(last()[2].poll, {
      question: { text: "Q?" },
      answers: [
        { poll_media: { text: "A" } },
        { poll_media: { text: "B", emoji: { name: "👍" } } },
        { poll_media: { text: "C", emoji: { id: "123" } } },
      ],
      duration: 2,
      allow_multiselect: true,
    });
    const raw = {
      question: { text: "Q?" },
      answers: [
        { answer_id: 1, poll_media: { text: "A" } },
        { answer_id: 2, poll_media: { text: "B", emoji: { id: "123", name: "x" } } },
      ],
      expiry: "2026-01-01T00:00:00Z",
      allow_multiselect: false,
      layout_type: 1,
    };
    assert.deepEqual(new Message(c, msg({ poll: raw })).poll, {
      question: "Q?",
      answers: [
        { id: 1, text: "A", emoji: null, votes: null },
        { id: 2, text: "B", emoji: "x:123", votes: null },
      ],
      multiple: false,
      endsAt: new Date("2026-01-01"),
      ended: false,
    });
    const m = new Message(
      c,
      msg({ poll: { ...raw, results: { is_finalized: true, answer_counts: [{ id: 2, count: 4, me_voted: false }] } } }),
    );
    assert.deepEqual(
      m.poll.answers.map((a) => a.votes),
      [0, 4],
    );
    assert.ok(m.poll.ended);
    assert.equal(new Message(c, msg()).poll, null);
    assert.ok((await m.fetchVoters(2))[0] instanceof User);
    assert.equal(last()[1], `/channels/${CH}/polls/${M}/answers/2?limit=100`);
    assert.ok((await m.endPoll()) instanceof Message);
    assert.deepEqual(last().slice(0, 2), ["POST", `/channels/${CH}/polls/${M}/expire`]);
    const vote = { user_id: JOE, channel_id: CH, message_id: M, guild_id: G, answer_id: 2 };
    await push("MESSAGE_POLL_VOTE_ADD", vote);
    await push("MESSAGE_POLL_VOTE_REMOVE", vote);
    assert.deepEqual(
      log.map((l) => l[0]),
      ["pollVoteAdd", "pollVoteRemove"],
    );
    assert.deepEqual(log[0][1], { userId: JOE, channelId: CH, messageId: M, guildId: G, answerId: 2 });
    const n = reqs().length;
    for (const o of [{ poll: { question: "", answers: [] } }, { stickerIds: ["1"] }])
      await assert.rejects(ch.send({ layout: [], ...o }), /poll or stickers/);
    assert.equal(reqs().length, n);
  },
  (q) => (q.url.includes("/answers/") ? { users: [user(JOE)] } : msg()),
);
run(
  "forwarding, stickers, pins, reactions",
  async ({ c, ch, last }) => {
    const m = new Message(c, msg());
    assert.equal(m.forwarded, null);
    const f = await m.forward("77");
    assert.deepEqual(last().slice(0, 3), [
      "POST",
      "/channels/77/messages",
      { message_reference: { type: 1, channel_id: CH, message_id: M } },
    ]);
    assert.equal(f.forwarded.content, "copy");
    await ch.send({ stickerIds: ["1", "2"] });
    assert.deepEqual(last()[2].sticker_ids, ["1", "2"]);
    const [p] = await ch.fetchPins({ limit: 5, before: new Date("2026-01-01") });
    assert.ok(p.message instanceof Message);
    assert.equal(p.pinnedAt.getUTCFullYear(), 2025);
    assert.equal(last()[1], `/channels/${CH}/messages/pins?limit=5&before=2026-01-01T00%3A00%3A00.000Z`);
    assert.ok((await m.fetchReactions("<a:x:123>", { limit: 3 }))[0] instanceof User);
    assert.equal(last()[1], `/channels/${CH}/messages/${M}/reactions/x%3A123?limit=3`);
    const e = new Emoji(c, G, emoji("123", "x"));
    await m.react(`${e}`);
    assert.match(last()[1], /reactions\/x%3A123\/@me$/);
    await m.react("x:123");
    assert.match(last()[1], /x%3A123\/@me$/);
    await m.removeReaction(`${e}`);
    assert.match(last()[1], /x%3A123\/@me$/);
    await m.react("👍");
    assert.match(last()[1], /%F0%9F%91%8D\/@me$/);
    await assert.rejects(async () => m.react(""));
  },
  (q) =>
    q.url.includes("/pins")
      ? { items: [{ pinned_at: "2025-05-05T00:00:00Z", message: msg() }], has_more: false }
      : q.method === "GET"
        ? [user(JOE)]
        : q.method === "POST"
          ? msg({ message_snapshots: [{ message: { content: "copy" } }] })
          : undefined,
);
const inv = (o = {}) => ({
  code: "abc",
  guild: { id: G },
  channel: { id: CH, type: 0 },
  inviter: user(JOE),
  expires_at: "2027-01-01T00:00:00Z",
  uses: 1,
  max_uses: 5,
  ...o,
});
run(
  "invites",
  async ({ c, g, ch, log, push, last }) => {
    const i = await ch.createInvite({ hours: 0.5, maxUses: 5, unique: true, reason: "r" });
    assert.deepEqual(last(), ["POST", `/channels/${CH}/invites`, { max_age: 1800, max_uses: 5, unique: true }, "r"]);
    assert.equal(`${i}`, "https://discord.gg/abc");
    assert.equal(i.guildId, G);
    assert.equal(i.channelId, CH);
    assert.equal(i.inviter.id, JOE);
    assert.equal(i.expiresAt.getUTCFullYear(), 2027);
    assert.equal(i.uses, 1);
    await ch.createInvite();
    assert.deepEqual(last()[2], {});
    await i.delete("x");
    assert.deepEqual(last(), ["DELETE", "/invites/abc", undefined, "x"]);
    assert.equal((await g.fetchInvites()).length, 1);
    assert.equal((await ch.fetchInvites())[0].maxUses, 5);
    for (const l of ["abc", "https://discord.gg/abc", "discord.com/invite/abc?event=1"]) {
      await c.fetchInvite(l);
      assert.equal(last()[1], "/invites/abc?with_counts=true");
    }
    const raw = {
      code: "new",
      channel_id: CH,
      guild_id: G,
      created_at: "2026-01-01T00:00:00Z",
      max_age: 3600,
      max_uses: 0,
      uses: 0,
      temporary: false,
    };
    await push("INVITE_CREATE", raw);
    await push("INVITE_CREATE", { ...raw, max_age: 0 });
    await push("INVITE_DELETE", { code: "new", channel_id: CH, guild_id: G });
    assert.ok(log[0][1] instanceof Invite);
    assert.equal(log[0][1].channelId, CH);
    assert.equal(log[0][1].guildId, G);
    assert.equal(log[0][1].inviter, null);
    assert.equal(log[0][1].expiresAt.toISOString(), "2026-01-01T01:00:00.000Z");
    assert.equal(log[1][1].expiresAt, null);
    assert.deepEqual(log[2][1], { code: "new", channelId: CH, guildId: G });
  },
  (q) => (q.method === "GET" && !q.url.startsWith("/invites") ? [inv()] : inv()),
);
run(
  "emojis",
  async ({ c, g, log, push, last }) => {
    assert.equal(`${g.emojis[0]}`, "<:one:41>");
    await push("GUILD_EMOJIS_UPDATE", { guild_id: G, emojis: [emoji("42", "two", { animated: true })] });
    assert.deepEqual(
      log[0][1].old.map((e) => e.name),
      ["one"],
    );
    assert.equal(`${c.guilds.get(G).emojis[0]}`, "<a:two:42>");
    assert.match(log[0][1].emojis[0].url, /42\.gif$/);
    assert.equal(c.guilds.get(G).roles.size, 1);
    await push("GUILD_EMOJIS_UPDATE", { guild_id: "5", emojis: [] });
    assert.equal(log[1][1].old, undefined);
    const e = await g.createEmoji({ name: "n", image: PNG, roles: ["1"], reason: "r" });
    assert.deepEqual(last(), [
      "POST",
      `/guilds/${G}/emojis`,
      { name: "n", image: "data:image/png;base64,iQE=", roles: ["1"] },
      "r",
    ]);
    await e.edit({ name: "z" });
    assert.deepEqual(last().slice(0, 3), ["PATCH", `/guilds/${G}/emojis/43`, { name: "z" }]);
    await e.delete("d");
    assert.equal(last()[3], "d");
    await assert.rejects(g.createEmoji({ name: "n", image: new Uint8Array([1]) }), /PNG/);
  },
  (q) => (q.method === "DELETE" ? undefined : emoji("43", "n")),
);
const ev = (o = {}) => ({
  id: "31",
  guild_id: G,
  channel_id: null,
  name: "Party",
  scheduled_start_time: "2026-01-01T00:00:00Z",
  scheduled_end_time: null,
  status: 1,
  entity_type: 3,
  entity_metadata: { location: "Park" },
  entity_id: null,
  ...o,
});
run(
  "scheduled events",
  async ({ g, log, push, reqs, last }) => {
    const startsAt = new Date("2026-01-01"),
      endsAt = new Date("2026-01-02");
    const e = await g.createScheduledEvent({
      name: "Party",
      startsAt,
      endsAt,
      location: "Park",
      image: PNG,
      reason: "r",
    });
    assert.ok(e instanceof ScheduledEvent);
    assert.deepEqual(last(), [
      "POST",
      `/guilds/${G}/scheduled-events`,
      {
        name: "Party",
        scheduled_start_time: startsAt.toISOString(),
        scheduled_end_time: endsAt.toISOString(),
        image: "data:image/png;base64,iQE=",
        entity_type: 3,
        entity_metadata: { location: "Park" },
        privacy_level: 2,
      },
      "r",
    ]);
    for (const [id, type] of [
      [VC, 2],
      [STAGE, 1],
    ]) {
      await g.createScheduledEvent({ name: "x", startsAt, channelId: id });
      assert.equal(last()[2].entity_type, type);
      assert.equal(last()[2].channel_id, id);
      assert.ok(!("entity_metadata" in last()[2]));
    }
    const n = reqs().length;
    await g.createScheduledEvent({ name: "x", startsAt, channelId: "99" });
    assert.deepEqual(
      reqs()
        .slice(n)
        .map((r) => r[1]),
      ["/channels/99", `/guilds/${G}/scheduled-events`],
    );
    assert.equal(last()[2].entity_type, 1);
    await assert.rejects(g.createScheduledEvent({ name: "x", startsAt, channelId: VC, location: "Park" }), /not both/);
    await e.edit({ name: "y" });
    assert.deepEqual(last()[2], { name: "y" });
    await e.edit({ channelId: VC });
    assert.deepEqual(last()[2], { entity_type: 2, channel_id: VC, entity_metadata: null });
    await e.edit({ location: "L", endsAt });
    assert.deepEqual(last()[2], {
      scheduled_end_time: endsAt.toISOString(),
      entity_type: 3,
      channel_id: null,
      entity_metadata: { location: "L" },
    });
    await e.start();
    assert.deepEqual(last()[2], { status: 2 });
    await e.end();
    assert.deepEqual(last()[2], { status: 4 });
    assert.equal(e.location, "Park");
    assert.equal(e.status, "scheduled");
    assert.equal(e.endsAt, null);
    await push("GUILD_SCHEDULED_EVENT_CREATE", ev());
    await push("GUILD_SCHEDULED_EVENT_UPDATE", ev({ status: 2 }));
    await push("GUILD_SCHEDULED_EVENT_DELETE", ev());
    assert.deepEqual(
      log.map((l) => l[0]),
      ["scheduledEventCreate", "scheduledEventUpdate", "scheduledEventDelete"],
    );
    assert.equal(log[1][1].status, "active");
    await log[1][1].end();
    assert.deepEqual(last()[2], { status: 3 });
    assert.equal((await e.fetchUsers({ limit: 2 }))[0].id, JOE);
    assert.equal(last()[1], `/guilds/${G}/scheduled-events/31/users?limit=2`);
    assert.equal((await g.fetchScheduledEvents())[0].name, "Party");
    await e.delete();
    assert.equal(last()[0], "DELETE");
  },
  (q) =>
    q.method === "DELETE"
      ? undefined
      : q.url.startsWith("/channels/99")
        ? { id: "99", type: 13 }
        : q.url.includes("/users")
          ? [{ user: user(JOE) }]
          : q.method === "GET"
            ? [ev()]
            : ev(),
);
test("audit log actions match Discord's", () => {
  const real = Object.fromEntries(
    Object.entries(AuditLogEvent)
      .filter(([k]) => isNaN(k))
      .map(([k, v]) => [k[0].toLowerCase() + k.slice(1), v]),
  );
  assert.deepEqual({ ...AuditLogActions }, real);
});
run(
  "audit log",
  async ({ g, log, push, last }) => {
    const [a, b] = await g.fetchAuditLog({ action: "memberKick", userId: JOE, limit: 2 });
    assert.equal(last()[1], `/guilds/${G}/audit-logs?action_type=20&user_id=${JOE}&limit=2`);
    assert.equal(a.action, "memberKick");
    assert.equal(a.user.id, JOE);
    assert.equal(a.targetId, ANN);
    assert.equal(a.reason, "spam");
    assert.ok(a.createdAt.getUTCFullYear() > 2015);
    assert.equal(b.action, null);
    assert.equal(b.user, null);
    assert.deepEqual(b.changes, [{ key: "name", old: "a", new: "b" }]);
    await assert.rejects(g.fetchAuditLog({ action: "typo" }), /Unknown audit log action/);
    await push("GUILD_AUDIT_LOG_ENTRY_CREATE", { id: M, guild_id: G, action_type: 22, user_id: JOE, target_id: ANN });
    assert.equal(log[0][1].action, "memberBanAdd");
    assert.equal(log[0][1].guildId, G);
    assert.equal(log[0][1].userId, JOE);
    assert.equal(log[0][1].reason, null);
  },
  () => ({
    users: [user(JOE)],
    audit_log_entries: [
      { id: M, action_type: 20, user_id: JOE, target_id: ANN, reason: "spam" },
      {
        id: M,
        action_type: 9999,
        user_id: null,
        target_id: null,
        changes: [{ key: "name", old_value: "a", new_value: "b" }],
      },
    ],
  }),
);
run(
  "waitFor names the missing intent for every new event",
  async ({ c }) => {
    for (const e of EVENTS.slice(0, -1)) await assert.rejects(c.waitFor(e, { seconds: 0.01 }), /intent/, e);
  },
  undefined,
  { intents: ["guilds"] },
);

const noop = () => {};
const synced = async (add, o) => {
  const s = await fake((q, send) => send(200, q.url.includes("/commands") ? [] : { id: "1" }));
  try {
    const c = new Client("t", { intents: [], rest: { baseURL: s.base } });
    add(c);
    await c.syncCommands(o);
    return JSON.parse(s.requests.at(-1).body);
  } finally {
    s.close();
  }
};
test("translated commands", async () => {
  const [roll, tag, info] = await synced((c) => {
    c.command({
      name: "roll",
      description: "Roll",
      nameTranslations: { de: "wurf" },
      descriptionTranslations: { de: "Würfeln" },
      options: {
        color: {
          type: "string",
          description: "c",
          nameTranslations: { de: "farbe" },
          descriptionTranslations: { de: "Farbe" },
          choices: ["x", { name: "Red", value: "red", nameTranslations: { de: "Rot" } }],
        },
      },
      run: noop,
    });
    c.command({ name: "tag set add", description: "a", nameTranslations: { de: "etikett satz neu" }, run: noop })
      .command({
        name: "tag set remove",
        description: "r",
        nameTranslations: { de: "etikett satz weg", fr: "marque lot retirer" },
        run: noop,
      })
      .command({ name: "tag list", description: "l", run: noop })
      .command({ type: "user", name: "Show info", nameTranslations: { de: "Alles über sie zeigen" }, run: noop });
  });
  assert.deepEqual(roll.name_localizations, { de: "wurf" });
  assert.deepEqual(roll.description_localizations, { de: "Würfeln" });
  const o = roll.options[0];
  assert.deepEqual([o.name_localizations, o.description_localizations], [{ de: "farbe" }, { de: "Farbe" }]);
  assert.deepEqual(o.choices, [
    { name: "x", value: "x" },
    { name: "Red", name_localizations: { de: "Rot" }, value: "red" },
  ]);
  assert.deepEqual(tag.name_localizations, { de: "etikett", fr: "marque" });
  const [set, list] = tag.options;
  assert.deepEqual(set.name_localizations, { de: "satz", fr: "lot" });
  assert.deepEqual(
    set.options.map((x) => x.name_localizations),
    [{ de: "neu" }, { de: "weg", fr: "retirer" }],
  );
  assert.equal(list.name_localizations, undefined);
  assert.deepEqual(info.name_localizations, { de: "Alles über sie zeigen" });
  const c = new Client("t", { intents: [] });
  assert.throws(
    () => c.command({ name: "tag add", description: "", nameTranslations: { de: "neu" }, run: noop }),
    /as many parts/,
  );
  await assert.rejects(
    synced((c) =>
      c
        .command({ name: "a b", description: "", nameTranslations: { de: "x y" }, run: noop })
        .command({ name: "a c", description: "", nameTranslations: { de: "z w" }, run: noop }),
    ),
    /both "x" and "z" for de/,
  );
});
test("user-installed commands", async () => {
  const add = (c) =>
    c
      .command({ name: "a", description: "", userInstall: true, run: noop })
      .command({ name: "b", description: "", run: noop })
      .command({ name: "g", description: "", userInstall: true, guildOnly: true, run: noop });
  const pick = (l) => l.map((x) => [x.contexts, x.integration_types]);
  assert.deepEqual(pick(await synced(add)), [
    [
      [0, 1, 2],
      [0, 1],
    ],
    [[0, 1], [0]],
    [[0], [0, 1]],
  ]);
  assert.deepEqual(pick(await synced(add, { guildId: G })), Array(3).fill([undefined, undefined]));
  const c = new Client("t", { intents: [] });
  add(c);
  assert.throws(() => c.command({ name: "a x", description: "", run: noop }));
  c.command({ name: "z a", description: "", userInstall: true, run: noop });
  assert.throws(() => c.command({ name: "z b", description: "", run: noop }), /userInstall/);
});
run("a user-installed command in a server without the bot", async ({ c, s, last }) => {
  const done = new Promise((r) =>
    c.command({
      name: "a",
      description: "",
      userInstall: true,
      async run(i) {
        assert.equal(i.guild, null);
        assert.equal(i.channel, null);
        assert.equal(i.guildId, "5");
        assert.ok(i.member.can("SendMessages"));
        await i.reply({ poll: { question: "q", answers: ["a"] } });
        r(i);
      },
    }),
  );
  s.conns[0].send(
    0,
    {
      id: "1",
      type: 2,
      token: "T",
      application_id: "9",
      guild_id: "5",
      channel: { id: "6", type: 0 },
      member: { ...member(JOE), permissions: "2048" },
      locale: "de",
      app_permissions: "0",
      context: 0,
      authorizing_integration_owners: { 1: JOE },
      data: { id: "3", name: "a", type: 1 },
    },
    50,
    "INTERACTION_CREATE",
  );
  await done;
  assert.equal(last()[2].data.poll.question.text, "q");
});
test("webhook polls", async () => {
  const s = await fake((q, send) => send(200, msg()));
  try {
    await new Webhook("https://discord.com/api/webhooks/1/tok", { rest: { baseURL: s.base } }).send({
      poll: { question: "q", answers: ["a"] },
    });
    assert.equal(JSON.parse(s.requests.at(-1).body).poll.question.text, "q");
  } finally {
    s.close();
  }
});
