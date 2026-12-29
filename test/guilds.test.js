import test from "node:test";
import assert from "node:assert/strict";
import { inspect } from "node:util";
import { PermissionFlagsBits } from "discord-api-types/v10";
import { Client, Channel, Guild, Member, Permissions, Role, User, Message } from "../dist/index.js";
import { fake, until } from "./fake.js";
const G = "900000000000000001",
  OWNER = "800000000000000001",
  MOD = "800000000000000002",
  JOE = "800000000000000003",
  R_MOD = "700000000000000001",
  R_LOW = "700000000000000002",
  CH = "600000000000000001",
  TH = "600000000000000002";
const user = (id, o = {}) => ({
  id,
  username: "u" + id.at(-1),
  global_name: null,
  discriminator: "0",
  avatar: null,
  ...o,
});
const role = (id, position, permissions, o = {}) => ({
  id,
  name: "r" + position,
  color: 0,
  hoist: false,
  position,
  permissions: String(permissions),
  managed: false,
  mentionable: false,
  flags: 0,
  ...o,
});
const member = (id, roles = [], o = {}) => ({
  user: user(id),
  nick: null,
  avatar: null,
  roles,
  joined_at: "2024-01-01T00:00:00.000Z",
  flags: 0,
  ...o,
});
const P = Permissions,
  base = P.ViewChannel | P.SendMessages | P.ReadMessageHistory;
const guild = (id = G, o = {}) => ({
  id,
  name: "Home",
  icon: "a_i",
  owner_id: OWNER,
  description: null,
  features: [],
  emojis: [],
  roles: [role(id, 0, base), role(R_MOD, 5, P.ModerateMembers), role(R_LOW, 1, 0n)],
  joined_at: "",
  large: false,
  member_count: 3,
  members: [member(JOE)],
  presences: [{}],
  voice_states: [],
  stage_instances: [],
  guild_scheduled_events: [],
  channels: [{ id: CH, type: 0, name: "general", permission_overwrites: [] }],
  threads: [{ id: TH, type: 11, name: "t", parent_id: CH }],
  ...o,
});
const msg = (o = {}) => ({
  id: "500000000000000001",
  channel_id: CH,
  content: "hi",
  author: user(JOE),
  embeds: [],
  attachments: [],
  ...o,
});
const run = (name, opts, fn, handler) =>
  test(name, { timeout: 9000 }, async () => {
    const s = await fake(
      handler ?? ((q, send) => (q.method === "DELETE" || q.method === "PUT" ? send(204) : send(200, {}))),
      {
        guilds: [G],
        onIdentify: (c, all) => {
          s.ready(c);
          for (const g of opts.send ?? [guild()]) c.send(0, g, 2, "GUILD_CREATE");
        },
        ...opts.fake,
      },
    );
    const c = new Client("tok", { intents: ["guilds"], rest: { baseURL: s.base, retries: 0 }, ...opts.client });
    const log = [];
    const errs = [];
    c.on("error", (e) => errs.push(e));
    for (const e of [
      "ready",
      "guildAdd",
      "guildUpdate",
      "guildRemove",
      "memberAdd",
      "memberUpdate",
      "memberRemove",
      "banAdd",
      "banRemove",
      "channelCreate",
      "channelUpdate",
      "channelDelete",
      "roleCreate",
      "roleUpdate",
      "roleDelete",
      "reactionAdd",
      "reactionRemove",
    ])
      c.on(e, (...a) => log.push([e, ...a]));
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
      await fn({ s, c, log, push, reqs });
      assert.deepEqual(errs, []);
    } finally {
      c.close();
      s.close();
    }
  });
test("permission bits match Discord's", () => {
  const { ManageEmojisAndStickers: _, ...real } = PermissionFlagsBits;
  assert.deepEqual({ ...Permissions }, { ...real });
});
run("servers are loaded once connect() resolves, without members", {}, async ({ c, log }) => {
  await c.connect();
  assert.deepEqual(log, [["ready"]]);
  const g = c.guilds.get(G);
  assert.ok(g instanceof Guild);
  assert.equal(g.name, "Home");
  assert.equal(g.memberCount, 3);
  assert.match(g.iconURL, /\.gif$/);
  assert.equal(g.roles.size, 3);
  assert.equal(c.channels.get(CH).guild, g);
  assert.equal(c.channels.get(TH).guildId, G);
  assert.ok(c.channels.get(TH).isThread);
  assert.equal(g.channels.size, 2);
  for (const k of ["members", "presences", "channels", "threads", "roles", "voice_states"]) assert.ok(!(k in g.raw), k);
  assert.ok(!inspect(g, { depth: 5 }).includes("Client"));
});
run(
  "a server with an outage does not block connect(), and coming back is not a join",
  { send: [], fake: { guilds: [G] } },
  async ({ c, log, push }) => {
    const t = Date.now();
    await c.connect();
    assert.ok(Date.now() - t >= 4900);
    assert.equal(c.guilds.size, 0);
    await push("GUILD_CREATE", guild());
    assert.deepEqual(
      log.map((x) => x[0]),
      ["ready"],
    );
    assert.equal(c.guilds.size, 1);
    await push("GUILD_DELETE", { id: G, unavailable: true });
    assert.equal(c.guilds.size, 1);
    assert.equal(log.length, 1);
  },
);
run("close while loading", { send: [] }, async ({ c, s, log }) => {
  const raw = new Promise((r) => c.once("raw", r));
  const p = c.connect();
  await raw;
  await new Promise((r) => setTimeout(r, 50));
  c.close();
  await assert.rejects(p, /closed before/);
  assert.equal(log.length, 0);
});
run("joining and leaving servers; a new session forgets old ones", {}, async ({ c, s, log, push }) => {
  await c.connect();
  const G2 = "900000000000000002",
    C2 = "600000000000000009";
  await push("GUILD_CREATE", guild(G2, { channels: [{ id: C2, type: 0 }], threads: [] }));
  assert.equal(log[1][0], "guildAdd");
  assert.equal(log[1][1].id, G2);
  assert.equal(c.channels.size, 3);
  await push("GUILD_DELETE", { id: G2 });
  assert.equal(log[2][0], "guildRemove");
  assert.equal(log[2][1].guild.id, G2);
  assert.equal(c.channels.size, 2);
  await push("GUILD_CREATE", guild(G2, { channels: [{ id: C2, type: 0 }], threads: [] }));
  s.conns[0].ws.close(4009);
  await until(() => log.filter((x) => x[0] === "ready").length === 2);
  assert.deepEqual([...c.guilds.keys()], [G]);
  assert.ok(!c.channels.has(C2));
});
run("channel, role and server updates", {}, async ({ c, log, push }) => {
  await c.connect();
  log.length = 0;
  const g = () => c.guilds.get(G);
  await push("CHANNEL_CREATE", { id: "61", type: 0, name: "new", guild_id: G });
  assert.equal(g().channels.get("61").name, "new");
  await push("CHANNEL_UPDATE", { id: "61", type: 0, name: "newer", guild_id: G });
  assert.equal(log[1][1].name, "newer");
  assert.equal(log[1][2].name, "new");
  await push("CHANNEL_DELETE", { id: CH, type: 0, name: "general", guild_id: G });
  assert.deepEqual([...c.channels.keys()], ["61"]);
  assert.equal(log[2][1].name, "general");
  await push("THREAD_CREATE", { id: "62", type: 11, parent_id: "61", guild_id: G });
  assert.ok(c.channels.has("62"));
  await push("THREAD_UPDATE", {
    id: "62",
    type: 11,
    parent_id: "61",
    guild_id: G,
    thread_metadata: { archived: true },
  });
  assert.ok(!c.channels.has("62"));
  await push("GUILD_ROLE_CREATE", { guild_id: G, role: role("71", 2, 0n) });
  await push("GUILD_ROLE_UPDATE", { guild_id: G, role: role("71", 3, 0n) });
  assert.equal(log[4][1].position, 3);
  assert.equal(log[4][2].position, 2);
  await push("GUILD_ROLE_DELETE", { guild_id: G, role_id: "71" });
  assert.equal(log[5][1].role.position, 3);
  assert.equal(g().roles.size, 3);
  const { channels, threads, members, presences, member_count, ...plain } = guild();
  await push("GUILD_UPDATE", { ...plain, name: "New" });
  assert.equal(g().name, "New");
  assert.equal(log[6][2].name, "Home");
  assert.equal(g().channels.size, 1);
  assert.equal(g().memberCount, 3);
});
run("members, bans, reactions", {}, async ({ c, log, push }) => {
  await c.connect();
  log.length = 0;
  await push("GUILD_MEMBER_ADD", { ...member(JOE, [], { nick: "Joe" }), guild_id: G });
  const m = log[0][1];
  assert.ok(m instanceof Member);
  assert.equal(m.displayName, "Joe");
  assert.equal(`${m}`, `<@${JOE}>`);
  assert.equal(m.guild.memberCount, 4);
  assert.equal(m.joinedAt.getUTCFullYear(), 2024);
  await push("GUILD_MEMBER_UPDATE", { ...member(JOE, [R_LOW]), guild_id: G });
  assert.deepEqual(log[1][1].roleIds, [R_LOW]);
  await push("GUILD_MEMBER_REMOVE", { user: user(JOE), guild_id: G });
  assert.equal(log[2][1].user.id, JOE);
  assert.equal(c.guilds.get(G).memberCount, 3);
  await push("GUILD_BAN_ADD", { user: user(JOE), guild_id: G });
  await push("GUILD_BAN_REMOVE", { user: user(JOE), guild_id: G });
  assert.deepEqual(
    log.slice(3).map((x) => x[0]),
    ["banAdd", "banRemove"],
  );
  const r = { user_id: JOE, channel_id: CH, message_id: "5", guild_id: G, burst: false };
  await push("MESSAGE_REACTION_ADD", { ...r, member: member(JOE), emoji: { id: null, name: "👍" } });
  await push("MESSAGE_REACTION_REMOVE", { ...r, emoji: { id: "12", name: "yes" } });
  assert.equal(log[5][1].emoji, "👍");
  assert.equal(log[5][1].member.id, JOE);
  assert.deepEqual(log[6][1], { userId: JOE, channelId: CH, messageId: "5", guildId: G, emoji: "yes:12", isSuper: false });
});
run("permissions and ranks", {}, async ({ c, push }) => {
  await c.connect();
  const m = (id, roles, o) => new Member(c, G, member(id, roles, o));
  const joe = m(JOE),
    mod = m(MOD, [R_MOD]),
    owner = m(OWNER);
  assert.ok(joe.can("SendMessages"));
  assert.ok(!joe.can("ModerateMembers"));
  assert.ok(mod.can("ModerateMembers"));
  assert.ok(owner.can("BanMembers"));
  assert.throws(() => joe.can("Fly"), /Unknown permission/);
  const until = new Date(Date.now() + 60000).toISOString();
  const quiet = m(MOD, [R_MOD], { communication_disabled_until: until });
  assert.ok(!quiet.can("SendMessages"));
  assert.ok(quiet.can("ViewChannel"));
  assert.ok(quiet.timedOutUntil);
  assert.equal(m(JOE, [], { communication_disabled_until: "2020-01-01T00:00:00Z" }).timedOutUntil, null);
  assert.ok(new Member(c, G, { ...member(JOE), permissions: "8" }).can("BanMembers"));
  const S = String(P.SendMessages),
    set = (o) => push("CHANNEL_UPDATE", { id: CH, type: 0, guild_id: G, permission_overwrites: o }),
    at = (x, id = CH) => x.can("SendMessages", c.channels.get(id));
  await set([{ id: G, type: 0, allow: "0", deny: S }]);
  assert.ok(!at(joe));
  assert.ok(!at(joe, TH), "threads follow their channel");
  assert.ok(at(owner));
  await set([
    { id: R_MOD, type: 0, allow: S, deny: "0" },
    { id: R_LOW, type: 0, allow: "0", deny: S },
    { id: G, type: 0, allow: "0", deny: S },
  ]);
  assert.ok(at(m(JOE, [R_MOD, R_LOW])), "role allows beat role denies");
  assert.ok(!at(m(JOE, [R_LOW])));
  await set([{ id: JOE, type: 1, allow: "0", deny: S }]);
  assert.ok(!at(joe));
  await set([{ id: G, type: 0, allow: "0", deny: String(P.ViewChannel) }]);
  assert.ok(!at(joe));
  assert.ok(owner.outranks(mod));
  assert.ok(!mod.outranks(owner));
  assert.ok(mod.outranks(joe));
  assert.ok(!joe.outranks(mod));
  assert.ok(!mod.outranks(m(JOE, [R_MOD])));
  assert.ok(!mod.outranks(mod));
  assert.ok(mod.outranks(m(JOE, [R_LOW])));
});
run(
  "moderation requests",
  {},
  async ({ c, reqs }) => {
    await c.connect();
    const m = new Member(c, G, member(JOE)),
      u = `/guilds/${G}/members/${JOE}`,
      g = c.guilds.get(G);
    await assert.rejects(m.timeout({ minutes: 0 }), /between/);
    await assert.rejects(m.timeout({ minutes: 40321 }), /between/);
    await assert.rejects(m.timeout({}), /between/);
    const after = await m.timeout({ minutes: 10, reason: "Späm" });
    assert.ok(after instanceof Member);
    await m.removeTimeout();
    await m.setNickname("N");
    await m.addRole(R_LOW, "x");
    await m.removeRole(R_LOW);
    await m.kick("bye");
    await m.ban({ deleteMessageDays: 1, reason: "b" });
    await g.ban("77");
    await g.unban("77", "ok");
    const [a, ...rest] = reqs();
    assert.equal(a[0] + a[1], "PATCH" + u);
    assert.ok(Math.abs(Date.parse(a[2].communication_disabled_until) - Date.now() - 600000) < 5000);
    assert.equal(a[3], "Sp%C3%A4m");
    assert.deepEqual(rest, [
      ["PATCH", u, { communication_disabled_until: null }, undefined],
      ["PATCH", u, { nick: "N" }, undefined],
      ["PUT", `${u}/roles/${R_LOW}`, undefined, "x"],
      ["DELETE", `${u}/roles/${R_LOW}`, undefined, undefined],
      ["DELETE", u, undefined, "bye"],
      ["PUT", `/guilds/${G}/bans/${JOE}`, { delete_message_seconds: 86400 }, "b"],
      ["PUT", `/guilds/${G}/bans/77`, { delete_message_seconds: 0 }, undefined],
      ["DELETE", `/guilds/${G}/bans/77`, undefined, "ok"],
    ]);
    await assert.rejects(m.addRole(".."));
    await assert.rejects(g.ban(undefined));
  },
  (q, send) => (q.method === "PATCH" ? send(200, member(JOE)) : send(204)),
);
run(
  "channels, roles, threads, messages",
  {},
  async ({ c, reqs }) => {
    await c.connect();
    const g = c.guilds.get(G),
      ch = c.channels.get(CH);
    const last = () => reqs().at(-1);
    assert.ok(
      (await g.createChannel({
        name: "x",
        slowmode: 5,
        permissionOverwrites: [
          { id: G, type: "role", deny: ["ViewChannel"] },
          { id: JOE, type: "member", allow: P.ViewChannel },
        ],
        reason: "r",
      })) instanceof Channel,
    );
    assert.deepEqual(last(), [
      "POST",
      `/guilds/${G}/channels`,
      {
        name: "x",
        rate_limit_per_user: 5,
        permission_overwrites: [
          { id: G, type: 0, allow: "0", deny: "1024" },
          { id: JOE, type: 1, allow: "1024", deny: "0" },
        ],
      },
      "r",
    ]);
    assert.ok(
      (await g.createRole({ name: "r", permissions: ["KickMembers", "BanMembers"], reason: "q" })) instanceof Role,
    );
    assert.deepEqual(last(), ["POST", `/guilds/${G}/roles`, { name: "r", permissions: "6" }, "q"]);
    await g.roles.get(R_LOW).edit({ color: 1 });
    assert.deepEqual(last().slice(0, 3), [
      "PATCH",
      `/guilds/${G}/roles/${R_LOW}`,
      { colors: { primary_color: 1, secondary_color: null, tertiary_color: null } },
    ]);
    await ch.edit({ topic: null });
    assert.deepEqual(last()[2], { topic: null });
    await ch.createThread({ name: "t" });
    assert.deepEqual(last()[2], { name: "t", type: 11 });
    await ch.createThread({ name: "t", private: true });
    assert.equal(last()[2].type, 12);
    await ch.createThread({ name: "post", message: "hello", tagIds: ["1"], autoArchive: 60 });
    assert.deepEqual(last()[2], {
      name: "post",
      auto_archive_duration: 60,
      applied_tags: ["1"],
      message: { content: "hello", allowed_mentions: { parse: ["roles", "users"], replied_user: true } },
    });
    const [m] = await ch.fetchMessages({ limit: 5, before: "9" });
    assert.ok(m instanceof Message);
    assert.equal(m.guildId, G);
    assert.equal(m.guild, g);
    assert.equal(m.member, null);
    assert.match(last()[1], /messages\?limit=5&before=9$/);
    await m.pin("p");
    assert.deepEqual(last(), ["PUT", `/channels/${CH}/messages/pins/${m.id}`, undefined, "p"]);
    await m.removeReaction("👍", JOE);
    assert.match(last()[1], new RegExp(`/reactions/%F0%9F%91%8D/${JOE}$`));
    await m.removeReaction("👍");
    assert.match(last()[1], /@me$/);
    await m.startThread({ name: "s" });
    assert.equal(last()[1], `/channels/${CH}/messages/${m.id}/threads`);
    const n = reqs().length;
    await ch.deleteMessages([]);
    assert.equal(reqs().length, n);
    await ch.deleteMessages(["1", "1"]);
    assert.equal(last()[0], "DELETE");
    await ch.deleteMessages(
      Array.from({ length: 201 }, (_, i) => String(i)),
      "z",
    );
    const bulk = reqs().slice(n + 1);
    assert.deepEqual(
      bulk.map((r) => r[2]?.messages.length),
      [100, 100, undefined],
    );
    assert.equal(bulk[0][3], "z");
    await c.sendDirectMessage(JOE, "yo");
    assert.deepEqual(
      reqs()
        .slice(-2)
        .map((r) => r[1]),
      ["/users/@me/channels", "/channels/55/messages"],
    );
    const f = await c.fetchGuild(G);
    assert.equal(f.memberCount, 42);
    assert.equal(f.roles.size, 3);
    assert.ok((await f.fetchMember(JOE)) instanceof Member);
    assert.ok((await c.fetchUser(JOE)) instanceof User);
    const [ban] = await f.fetchBans({ limit: 2 });
    assert.equal(ban.reason, "x");
    assert.ok(ban.user instanceof User);
  },
  (q, send) => {
    if (q.method === "PUT" || q.method === "DELETE") return send(204);
    const p = q.url.split("?")[0];
    if (p.endsWith("/@me/channels")) return send(200, { id: "55", type: 1 });
    if (p.endsWith("/bans")) return send(200, [{ user: user(JOE), reason: "x" }]);
    if (/members\/\d+$/.test(p)) return send(200, member(JOE));
    if (/users\/\d+$/.test(p)) return send(200, user(JOE));
    if (/\/roles/.test(p)) return send(200, role("71", 1, 0n));
    if (p === `/guilds/${G}`) return send(200, { ...guild(), approximate_member_count: 42 });
    if (q.method === "GET" && p.endsWith("/messages")) return send(200, [msg()]);
    if (p.endsWith("/messages")) return send(200, msg({ channel_id: "55" }));
    send(200, { id: "61", type: 0, guild_id: G });
  },
);
run("cache off, and no guilds intent", { client: { cache: false } }, async ({ c, log, push }) => {
  await c.connect();
  assert.deepEqual(log, [["ready"]]);
  await push("CHANNEL_CREATE", { id: "61", type: 0, guild_id: G });
  assert.equal(c.guilds.size + c.channels.size, 0);
  assert.equal(log.at(-1)[1].guild, null);
  await push("GUILD_CREATE", guild("900000000000000002"));
  assert.equal(log.at(-1)[0], "guildAdd");
  assert.equal(log.at(-1)[1].roles.size, 3);
  assert.equal(c.guilds.size, 0);
  assert.throws(() => new Member(c, G, member(JOE)).can("BanMembers"), /"guilds" intent/);
  assert.ok(new Member(c, G, { ...member(JOE), permissions: "4" }).can("BanMembers"));
});
run("no guilds intent: ready at once", { send: [], client: { intents: [] } }, async ({ c }) => {
  const t = Date.now();
  await c.connect();
  assert.ok(Date.now() - t < 4500);
});
run("member option, member and guild on messages and interactions", {}, async ({ c, push }) => {
  await c.connect();
  const got = [];
  c.command({
    name: "k",
    description: "d",
    options: {
      who: { type: "member", description: "d", required: true },
      u: { type: "user", description: "d" },
      r: { type: "role", description: "d" },
      ch: { type: "channel", description: "d" },
    },
    run: (i, o) => got.push([i, o]),
  });
  const { user: _, ...partial } = member(JOE, [R_LOW]);
  const ix = (resolved) => ({
    id: "1",
    application_id: "2",
    type: 2,
    token: "t",
    guild_id: G,
    channel: { id: CH },
    member: { ...member(MOD), permissions: "8" },
    locale: "en",
    data: {
      type: 1,
      name: "k",
      options: [
        { name: "who", type: 6, value: JOE },
        { name: "u", type: 6, value: JOE },
        { name: "r", type: 8, value: R_LOW },
        { name: "ch", type: 7, value: CH },
      ],
      resolved,
    },
  });
  const users = { [JOE]: user(JOE) },
    roles = { [R_LOW]: role(R_LOW, 1, 0n) },
    channels = { [CH]: { id: CH, type: 0, name: "general", permissions: "0" } };
  await push(
    "INTERACTION_CREATE",
    ix({ users, roles, channels, members: { [JOE]: { ...partial, permissions: "0" } } }),
  );
  await push("INTERACTION_CREATE", ix({ users, roles, channels }));
  await until(() => got.length === 2);
  const [i, o] = got[0];
  assert.ok(o.who instanceof Member);
  assert.deepEqual(o.who.roleIds, [R_LOW]);
  assert.ok(o.u instanceof User);
  assert.ok(o.r instanceof Role);
  assert.equal(o.ch, c.channels.get(CH));
  assert.ok(i.member.can("KickMembers"));
  assert.equal(i.guild.name, "Home");
  assert.equal(i.channel.name, "general");
  assert.equal(got[1][1].who, undefined);
  const m = new Promise((r) => c.once("messageCreate", r));
  await push("MESSAGE_CREATE", msg({ guild_id: G, member: partial }));
  assert.equal((await m).member.id, JOE);
  assert.ok((await m).member.can("SendMessages"));
  assert.equal((await m).channel.name, "general");
});
