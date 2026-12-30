// What a bot remembers with the "cache" option: members, messages and who is online.
import test from "node:test";
import assert from "node:assert/strict";
import { Client } from "../dist/index.js";
import { fake, until } from "./fake.js";

const G = "900";
const user = (id, name = `user${id}`) => ({ id, username: name, discriminator: "0", global_name: null, avatar: null });
const member = (id, extra = {}) => ({ user: user(id), roles: [], joined_at: null, nick: null, flags: 0, ...extra });
const message = (id, content, extra = {}) => ({
  id,
  channel_id: "8",
  guild_id: G,
  content,
  author: user("5"),
  embeds: [],
  attachments: [],
  ...extra,
});
const guild = (extra = {}) => ({
  id: G,
  name: "Home",
  owner_id: "1",
  roles: [],
  emojis: [],
  member_count: 2,
  channels: [{ id: "8", type: 0, name: "chat" }],
  threads: [],
  members: [member("1")],
  presences: [],
  voice_states: [],
  stage_instances: [],
  guild_scheduled_events: [],
  ...extra,
});

/** Starts a client on the imitation Discord, and returns a function that sends it an event. */
async function start(t, options, extra) {
  const server = await fake((_, send) => send(200, {}), {
    guilds: [G],
    onIdentify: (connection) => {
      server.ready(connection);
      connection.send(0, guild(extra), 2, "GUILD_CREATE");
    },
  });
  const client = new Client("t", { rest: { baseURL: server.base }, ...options });
  t.after(() => (client.close(), server.close()));
  await client.connect();
  let seq = 10;
  const send = (name, data) => server.conns.at(-1).send(0, data, seq++, name);
  return { client, server, send, guild: client.guilds.get(G) };
}
const everything = {
  intents: ["guilds", "guildMembers", "guildPresences", "guildMessages", "guildVoiceStates"],
  cache: { members: true, messages: 2, presences: true },
};

test("nothing more is remembered unless a bot asks for it", async (t) => {
  const { client, send, guild } = await start(t, { intents: everything.intents });
  send("MESSAGE_CREATE", message("1", "hi", { member: member("5") }));
  await client.waitFor("messageCreate");
  send("MESSAGE_DELETE", { id: "1", channel_id: "8", guild_id: G });
  assert.deepEqual(await client.waitFor("messageDelete"), { id: "1", channelId: "8", guildId: G, message: undefined });
  send("GUILD_MEMBER_UPDATE", { ...member("1", { nick: "A" }), guild_id: G });
  const [updated, old] = await new Promise((resolve) => client.once("memberUpdate", (...args) => resolve(args)));
  assert.equal(updated.nickname, "A");
  assert.equal(old, undefined);
  assert.equal(guild.members.size + guild.presences.size + client.channels.get("8").messages.size, 0);
});

test("wrong options are refused with the intent that is missing", () => {
  const make = (intents, cache) => () => new Client("t", { intents, cache });
  assert.throws(make(["guilds"], { members: true }), /members needs the guildMembers intent$/);
  assert.throws(make([], { presences: true }), /guilds and guildPresences intents/);
  assert.throws(make(["guilds"], { messages: 5 }), /guildMessages intent/);
  assert.throws(make(["guildMessages"], { messages: -1 }), /whole number/);
  assert.throws(make(["guildMessages"], { messages: true }), /whole number/);
  make(["directMessages"], { messages: 5 })();
});

test("members come, change and leave", async (t) => {
  const { client, send, guild } = await start(t, everything);
  assert.deepEqual([...guild.members.keys()], ["1"]);

  send("GUILD_MEMBER_ADD", { ...member("2"), guild_id: G });
  await client.waitFor("memberAdd");
  assert.equal(guild.members.get("2").displayName, "user2");

  // Discord leaves fields out that did not change.
  send("GUILD_MEMBER_UPDATE", { guild_id: G, user: user("2"), roles: ["50"], joined_at: null });
  const [now, before] = await new Promise((resolve) => client.once("memberUpdate", (...args) => resolve(args)));
  assert.deepEqual([before.roleIds, now.roleIds], [[], ["50"]]);
  assert.equal(now.raw.flags, 0);
  assert.equal(guild.members.get("2"), now);

  send("GUILD_MEMBER_REMOVE", { guild_id: G, user: user("2") });
  const left = await client.waitFor("memberRemove");
  assert.deepEqual(left.member.roleIds, ["50"]);
  assert.equal(guild.members.has("2"), false);

  // People who write something are remembered too.
  send("MESSAGE_CREATE", message("1", "hi", { member: { roles: ["7"], joined_at: null, flags: 0 } }));
  await client.waitFor("messageCreate");
  assert.deepEqual(guild.members.get("5").roleIds, ["7"]);
});

test("messages are kept up to the limit, with what they said before", async (t) => {
  const { client, send } = await start(t, everything);
  const channel = client.channels.get("8");
  for (const id of ["1", "2", "3"]) {
    send("MESSAGE_CREATE", message(id, `text ${id}`));
    await client.waitFor("messageCreate");
  }
  assert.deepEqual([...channel.messages.keys()], ["2", "3"]);

  send("MESSAGE_UPDATE", message("2", "new"));
  const [now, before] = await new Promise((resolve) => client.once("messageUpdate", (...args) => resolve(args)));
  assert.deepEqual([before.content, now.content], ["text 2", "new"]);
  assert.deepEqual([...channel.messages.keys()], ["2", "3"]);

  send("MESSAGE_UPDATE", message("1", "forgotten"));
  await client.waitFor("messageUpdate");
  assert.equal(channel.messages.has("1"), false);

  const deleted = [];
  client.on("messageDelete", (gone) => deleted.push(gone.message?.content));
  send("MESSAGE_DELETE_BULK", { ids: ["1", "2", "3"], channel_id: "8", guild_id: G });
  await until(() => deleted.length === 3);
  assert.deepEqual(deleted, [undefined, "new", "text 3"]);
  assert.equal(channel.messages.size, 0);
});

test("a changed channel keeps its messages, a deleted one does not", async (t) => {
  const { client, send } = await start(t, everything);
  send("MESSAGE_CREATE", message("1", "hi"));
  await client.waitFor("messageCreate");
  const old = client.channels.get("8");
  send("CHANNEL_UPDATE", { id: "8", type: 0, name: "new", guild_id: G });
  await client.waitFor("channelUpdate");
  assert.equal(client.channels.get("8").messages.size, 1);
  // Discord sends the server again after an outage.
  send("GUILD_CREATE", guild());
  send("CHANNEL_DELETE", { id: "8", type: 0, name: "new", guild_id: G });
  let kept;
  client.on("raw", ({ t }) => {
    if (t === "GUILD_CREATE") kept = old.messages.size;
  });
  await client.waitFor("channelDelete");
  assert.equal(kept, 1);
  assert.equal(old.messages.size, 0);
});

test("a server that is gone leaves nothing behind", async (t) => {
  const { client, send, guild } = await start(t, everything, { presences: [{ user: { id: "1" }, status: "idle" }] });
  send("MESSAGE_CREATE", message("1", "hi"));
  await client.waitFor("messageCreate");
  const channel = client.channels.get("8");
  assert.deepEqual([guild.members.size, guild.presences.size, channel.messages.size], [1, 1, 1]);
  send("GUILD_DELETE", { id: G });
  await client.waitFor("guildRemove");
  assert.deepEqual([guild.members.size, guild.presences.size, channel.messages.size], [0, 0, 0]);
});

test("who is online, and what they do", async (t) => {
  const { client, send, guild } = await start(t, everything);
  const next = () => new Promise((resolve) => client.once("presenceUpdate", (...args) => resolve(args)));
  assert.equal(guild.members.get("1").presence, null);

  send("PRESENCE_UPDATE", {
    guild_id: G,
    user: { id: "1" },
    status: "dnd",
    client_status: { mobile: "dnd" },
    activities: [
      {
        name: "Spotify",
        type: 2,
        details: "Song",
        state: "Artist",
        created_at: 1,
        timestamps: { start: 1000, end: 2000 },
      },
      { name: "New", type: 99, created_at: 1 },
    ],
  });
  const [online, before] = await next();
  assert.equal(before, undefined);
  assert.equal(guild.members.get("1").presence, online);
  assert.deepEqual([online.userId, online.status, online.devices], ["1", "dnd", { mobile: "dnd" }]);
  assert.deepEqual(online.activities[0], {
    type: "listening",
    name: "Spotify",
    details: "Song",
    state: "Artist",
    url: null,
    startedAt: new Date(1000),
    endsAt: new Date(2000),
    largeImage: null,
    smallImage: null,
    party: null,
  });
  assert.equal(online.activities[1].type, null);

  send("PRESENCE_UPDATE", { guild_id: G, user: { id: "1" }, status: "offline", activities: [], client_status: {} });
  const [offline, old] = await next();
  assert.deepEqual([old.status, offline.status], ["dnd", "offline"]);
  assert.equal(guild.members.get("1").presence, null);
});

test("messages do not add up in channels Aypa does not know", async (t) => {
  // Direct messages, and servers without the "guilds" intent: nobody tells when these channels are gone.
  const { client, send } = await start(t, { ...everything, intents: [...everything.intents, "directMessages"] });
  let seen = 0;
  client.on("messageCreate", () => seen++);
  const direct = (id, channel) => message(id, "hi", { channel_id: channel, guild_id: undefined });
  const isKept = (id, channel) => client.cache.messagesOf(channel).has(id);
  send("MESSAGE_CREATE", message("1", "in the server"));
  for (let i = 0; i < 1000; i++) send("MESSAGE_CREATE", direct(`5${i}`, `7${i}`));
  await until(() => seen === 1001);
  assert.ok(isKept("50", "70"));
  // The first channel is used again, so the second one is the oldest now.
  send("MESSAGE_CREATE", direct("6", "70"));
  send("MESSAGE_CREATE", direct("51000", "71000"));
  await until(() => seen === 1003);
  assert.deepEqual([isKept("6", "70"), isKept("51", "71"), isKept("52", "72"), isKept("51000", "71000")], [true, false, true, true]);
  assert.ok(isKept("1", "8"));
});

test("messages go when their channel, thread or server goes", async (t) => {
  const thread = { id: "20", type: 11, name: "t", guild_id: G, parent_id: "8", thread_metadata: { archived: false } };
  const { client, send } = await start(t, everything, {
    channels: [8, 9, 10].map((id) => ({ id: String(id), type: 0, name: "c" })),
    threads: [thread],
  });
  let seen = 0;
  client.on("raw", () => seen++);
  const kept = () => ["8", "9", "10", "20"].filter((id) => client.cache.messagesOf(id).size);
  for (const id of ["8", "9", "10", "20"]) send("MESSAGE_CREATE", message(`1${id}`, "hi", { channel_id: id }));
  await until(() => seen === 4);
  assert.deepEqual(kept(), ["8", "9", "10", "20"]);
  send("THREAD_UPDATE", { ...thread, thread_metadata: { archived: true } });
  send("CHANNEL_DELETE", { id: "9", type: 0, name: "c", guild_id: G });
  await until(() => seen === 6);
  assert.deepEqual(kept(), ["8", "10"]);
  send("GUILD_DELETE", { id: G });
  await until(() => seen === 7);
  assert.deepEqual(kept(), []);
});

test("nobody comes twice in a loop that waits, even if they change", async (t) => {
  const { client, send, guild } = await start(t, everything, { members: [member("1"), member("2"), member("3")] });
  const seen = [];
  for (const { id } of guild.members.values()) {
    seen.push(id);
    if (seen.length > 5) break;
    send("GUILD_MEMBER_UPDATE", { ...member(id, { nick: "new" }), guild_id: G });
    await client.waitFor("memberUpdate");
  }
  assert.deepEqual(seen, ["1", "2", "3"]);
});

test("large bots choose which members to remember", async (t) => {
  const me = "80351110224678912";
  const { server, send, client, guild } = await start(
    t,
    { intents: everything.intents, cache: { members: { limit: 3, filter: ({ user }) => user.username !== "nobody" } } },
    { members: [member(me), member("1"), member("2"), member("3")] },
  );
  assert.deepEqual([...guild.members.keys()], [me, "2", "3"]);

  // Whoever does something moves to the end of the line, and the first one in it has to go.
  send("MESSAGE_CREATE", message("1", "hi", { author: user("2"), member: member("2") }));
  await client.waitFor("messageCreate");
  send("GUILD_MEMBER_ADD", { ...member("4"), guild_id: G });
  await client.waitFor("memberAdd");
  assert.deepEqual([...guild.members.keys()].sort(), ["2", "4", me].sort());

  // Someone who no longer passes the filter is forgotten, but was known before.
  send("GUILD_MEMBER_UPDATE", { guild_id: G, user: user("4", "nobody"), roles: [], joined_at: null });
  const [, old] = await new Promise((resolve) => client.once("memberUpdate", (...args) => resolve(args)));
  assert.equal(old.user.username, "user4");
  assert.equal(guild.members.has("4"), false);

  // Everyone that is asked for comes back, however many are remembered.
  const loading = guild.loadMembers(["5", "6", "7", "8"]);
  const request = () => server.conns[0].got.find(({ op }) => op === 8);
  await until(request);
  send("GUILD_MEMBERS_CHUNK", { guild_id: G, members: ["5", "6", "7", "8"].map((id) => member(id)), chunk_index: 0, chunk_count: 1, nonce: request().d.nonce });
  assert.equal((await loading).length, 4);
  assert.equal(guild.members.size, 3);
});

test("emojis, stickers and threads can be left out", async (t) => {
  const emoji = { id: "70", name: "a" };
  const thread = { id: "81", type: 11, name: "thread", guild_id: G, parent_id: "8", thread_metadata: { archived: false } };
  const { send, client, guild } = await start(
    t,
    { intents: ["guilds", "guildExpressions"], cache: { leaveOut: ["emojis", "stickers", "threads"] } },
    { emojis: [emoji], stickers: [{ id: "71", name: "s" }], threads: [thread] },
  );
  const empty = (one) => assert.deepEqual([one.emojis, one.stickers, [...one.channels.keys()]], [[], [], ["8"]]);
  empty(guild);

  // Events still have everything.
  const raw = [];
  client.on("raw", ({ t: name, d }) => name === "GUILD_UPDATE" && raw.push(d.emojis.length));
  send("GUILD_UPDATE", { id: G, name: "New", owner_id: "1", roles: [], emojis: [emoji], stickers: [] });
  await client.waitFor("guildUpdate");
  assert.deepEqual(raw, [1]);
  send("GUILD_EMOJIS_UPDATE", { guild_id: G, emojis: [emoji] });
  const { emojis, old } = await client.waitFor("emojisUpdate");
  assert.equal(emojis.length, 1);
  assert.equal(old, undefined);
  send("THREAD_CREATE", { ...thread, id: "82", newly_created: true });
  assert.equal((await client.waitFor("threadCreate")).name, "thread");
  empty(client.guilds.get(G));
});

test("wrong limits are refused", () => {
  const make = (cache) => () => new Client("t", { intents: ["guilds", "guildMembers"], cache });
  assert.throws(make({ members: { limit: 0 } }), /whole number above 0/);
  assert.throws(make({ leaveOut: ["roles"] }), /can only have emojis, stickers, threads, got "roles"/);
});
