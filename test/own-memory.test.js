// Members and messages in a store of the bot's own: "cache.store".
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { Client } from "../dist/index.js";
import { cacheFile } from "../dist/storage/index.js";
import { fake, until } from "./fake.js";

const G = "900";
const DAY = 86_400_000;
const idAt = (time) => String(BigInt(time - 1420070400000) << 22n);
const M = idAt(Date.now() - 1000);
const user = (id) => ({ id, username: `user${id}`, discriminator: "0", global_name: null, avatar: null });
const member = (id, extra = {}) => ({ user: user(id), roles: [], joined_at: null, nick: null, deaf: false, mute: false, flags: 0, ...extra });
const message = (id, content, extra = {}) => ({ id, channel_id: "8", guild_id: G, content, author: user("5"), embeds: [], attachments: [], ...extra });
const guild = {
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
};

/** A store that takes as long as you want, and notes what is asked. */
function slowStore({ wait = 0, values = new Map() } = {}) {
  const calls = [];
  const later = (name, run) => async (key, ...rest) => {
    calls.push(`${name} ${key.replace(M, "M")}`);
    if (store.wait) await sleep(store.wait);
    return run(key, ...rest);
  };
  const store = {
    wait,
    calls,
    values,
    seconds: new Map(),
    get: later("get", (key) => values.get(key)),
    set: later("set", (key, value, seconds) => {
      values.set(key, value);
      store.seconds.set(key, seconds);
    }),
    delete: later("delete", (key) => values.delete(key)),
  };
  return store;
}

async function start(t, store, cache = { members: { limit: 2 }, messages: 1 }) {
  const server = await fake((_, send) => send(200, {}), {
    guilds: [G],
    onIdentify: (connection) => {
      server.ready(connection);
      connection.send(0, guild, 2, "GUILD_CREATE");
    },
  });
  const client = new Client("t", { rest: { baseURL: server.base }, intents: ["guilds", "guildMembers", "guildMessages"], cache: { ...cache, store } });
  const log = [];
  const errors = [];
  client.on("error", (error) => errors.push(error));
  client.on("messageCreate", (m) => log.push(`create ${m.content}`));
  client.on("messageUpdate", (m, old) => log.push(`${old?.content} -> ${m.content}`));
  client.on("messageDelete", ({ message }) => log.push(`deleted ${message?.content}`));
  client.on("memberAdd", (m) => log.push(`joined ${m.nickname}`));
  client.on("memberUpdate", (m, old) => log.push(`${old?.nickname} -> ${m.nickname}, muted: ${m.raw.mute}`));
  client.on("memberRemove", ({ member }) => log.push(`left ${member?.nickname}`));
  t.after(() => (client.close(), server.close()));
  await client.connect();
  let seq = 10;
  const send = (name, data) => server.conns.at(-1).send(0, data, seq++, name);
  const logged = async (count) => {
    await until(() => log.length >= count);
    return log.splice(0);
  };
  return { client, send, logged, log, errors, guild: client.guilds.get(G), channel: client.channels.get("8") };
}
const gone = (id) => ({ id, channel_id: "8", guild_id: G });

test("messages: known after they are forgotten in memory, and after a restart", async (t) => {
  const store = slowStore();
  const bot = await start(t, store);
  bot.send("MESSAGE_CREATE", message(M, "one"));
  bot.send("MESSAGE_CREATE", message(idAt(Date.now()), "two"));
  await bot.logged(2);
  assert.deepEqual([...bot.channel.messages.values()].map((m) => m.content), ["two"]);
  assert.equal((await bot.channel.findMessage(M)).content, "one");
  assert.equal(await bot.channel.findMessage("1"), undefined);
  bot.send("MESSAGE_UPDATE", message(M, "one!"));
  assert.deepEqual(await bot.logged(1), ["one -> one!"]);

  const again = await start(t, store);
  assert.equal(again.channel.messages.size, 0);
  again.send("MESSAGE_UPDATE", message(M, "one?"));
  again.send("MESSAGE_DELETE", gone(M));
  assert.deepEqual(await again.logged(2), ["one! -> one?", "deleted one?"]);
  await until(() => !store.values.has(`aypa:message:8:${M}`));
  assert.deepEqual([bot.errors, again.errors], [[], []]);
});

test("a slow store: everything about one message stays in order", async (t) => {
  const store = slowStore({ wait: 40 });
  const { send, logged } = await start(t, store);
  send("MESSAGE_CREATE", message(M, "a"));
  send("MESSAGE_UPDATE", message(M, "b"));
  send("MESSAGE_CREATE", message(idAt(Date.now()), "other"));
  send("MESSAGE_UPDATE", message(M, "c"));
  send("MESSAGE_DELETE", gone(M));
  assert.deepEqual(await logged(5), ["create a", "create other", "a -> b", "b -> c", "deleted c"]);
  await until(() => !store.values.has(`aypa:message:8:${M}`));
  assert.deepEqual(store.calls.filter((call) => call.endsWith(":M")).at(-1), "delete aypa:message:8:M");
});

test("many messages at once are deleted in order", async (t) => {
  const store = slowStore({ wait: 10 });
  const { send, logged } = await start(t, store);
  const ids = [0, 1, 2].map((i) => idAt(Date.now() + i));
  ids.forEach((id, i) => send("MESSAGE_CREATE", message(id, `${i}`)));
  await logged(3);
  await until(() => store.values.size >= 4);
  send("MESSAGE_DELETE_BULK", { ids: [...ids, "77"], channel_id: "8", guild_id: G });
  assert.deepEqual(await logged(4), ["deleted 0", "deleted 1", "deleted 2", "deleted undefined"]);
});

test("members: merged with what only the store knows", async (t) => {
  const store = slowStore({ wait: 20 });
  store.values.set(`aypa:member:${G}:7`, JSON.stringify(member("7", { nick: "A", mute: true })));
  const { send, logged, guild } = await start(t, store);
  const { mute: _, deaf: __, ...partial } = member("7", { nick: "B" });
  send("GUILD_MEMBER_UPDATE", { ...partial, guild_id: G });
  send("GUILD_MEMBER_UPDATE", { ...partial, nick: "C", guild_id: G });
  assert.deepEqual(await logged(2), ["A -> B, muted: true", "B -> C, muted: true"]);
  assert.equal(guild.members.get("7").raw.mute, true);
  await until(() => JSON.parse(store.values.get(`aypa:member:${G}:7`)).nick === "C");

  // Leaves and is back at once: the new entry must not be deleted.
  send("GUILD_MEMBER_REMOVE", { user: user("7"), guild_id: G });
  send("GUILD_MEMBER_ADD", { ...member("7", { nick: "D" }), guild_id: G });
  assert.deepEqual(await logged(2), ["left C", "joined D"]);
  await sleep(120);
  assert.equal(JSON.parse(store.values.get(`aypa:member:${G}:7`)).nick, "D");
});

test("members: found again, and only written when something changed", async (t) => {
  const store = slowStore();
  store.values.set(`aypa:member:${G}:7`, JSON.stringify(member("7", { nick: "A", flags: 3 })));
  const { send, logged, guild } = await start(t, store);
  assert.equal((await guild.findMember("7")).nickname, "A");
  assert.equal(await guild.findMember("404"), undefined);
  const { user: author, flags: _, ...partial } = member("7", { nick: "A" });
  for (let i = 0; i < 3; i++) send("MESSAGE_CREATE", message(idAt(Date.now() + i), "x", { author, member: partial }));
  await logged(3);
  await until(() => guild.members.get("7")?.raw.flags === 3);
  assert.equal(store.calls.filter((call) => call === `set aypa:member:${G}:7`).length, 0);
  // Only two are kept in memory, and the store has everyone.
  for (const id of ["11", "12", "13"]) send("GUILD_MEMBER_ADD", { ...member(id, { nick: id }), guild_id: G });
  await logged(3);
  assert.equal(guild.members.has("11"), false);
  assert.equal((await guild.findMember("11")).nickname, "11");
});

test("members that the bot does not want are not saved", async (t) => {
  const store = slowStore();
  const { send, logged } = await start(t, store, { members: { filter: (m) => m.nickname !== "no" } });
  send("GUILD_MEMBER_ADD", { ...member("7", { nick: "no" }), guild_id: G });
  send("GUILD_MEMBER_ADD", { ...member("8", { nick: "yes" }), guild_id: G });
  await logged(2);
  await until(() => store.values.has(`aypa:member:${G}:8`));
  assert.ok(!store.values.has(`aypa:member:${G}:7`));
  send("GUILD_MEMBER_UPDATE", { ...member("8", { nick: "no" }), guild_id: G });
  assert.deepEqual(await logged(1), ["yes -> no, muted: false"]);
  await until(() => !store.values.has(`aypa:member:${G}:8`));
});

test("how long messages are kept", async (t) => {
  const store = slowStore();
  const { send, logged } = await start(t, store, { messages: 5, storeDays: 2 });
  const old = idAt(Date.now() - 1.5 * DAY);
  const tooOld = idAt(Date.now() - 3 * DAY);
  for (const id of [old, tooOld, M]) send("MESSAGE_UPDATE", message(id, "x"));
  await logged(3);
  await until(() => store.seconds.size === 2);
  assert.ok(Math.abs(store.seconds.get(`aypa:message:8:${old}`) - 43_200) < 60);
  assert.ok(Math.abs(store.seconds.get(`aypa:message:8:${M}`) - 172_800) < 60);
});

test("a store that fails or hangs does not stop the bot", async (t) => {
  const broken = { get: () => Promise.reject(new Error("no connection")), set: () => { throw new Error("no connection"); }, delete: () => Promise.reject(new Error("no")) };
  const bot = await start(t, broken);
  bot.send("MESSAGE_CREATE", message(M, "a"));
  bot.send("MESSAGE_UPDATE", message(M, "b"));
  bot.send("MESSAGE_DELETE", gone("5"));
  bot.send("GUILD_MEMBER_REMOVE", { user: user("1"), guild_id: G });
  const log = await bot.logged(4);
  assert.deepEqual(log.toSorted(), ["a -> b", "create a", "deleted undefined", "left null"].toSorted());
  assert.equal(bot.errors.length, 1, "one error a minute");
  assert.match(bot.errors[0].message, /"cache\.store" failed.*no connection/);

  const hanging = { get: () => new Promise(() => {}), set: () => new Promise(() => {}), delete: () => new Promise(() => {}) };
  const stuck = await start(t, hanging);
  const before = performance.now();
  stuck.send("MESSAGE_DELETE", gone("5"));
  assert.deepEqual(await stuck.logged(1), ["deleted undefined"]);
  assert.ok(performance.now() - before < 4000);
  assert.match(stuck.errors[0].message, /no answer after 2 seconds/);

  const wrong = slowStore({ values: new Map([["aypa:message:8:5", "{oops"]]) });
  const odd = await start(t, wrong);
  odd.send("MESSAGE_DELETE", gone("5"));
  assert.deepEqual(await odd.logged(1), ["deleted undefined"]);
});

test("an error in a listener is not a problem of the store", async (t) => {
  const store = slowStore();
  store.values.set(`aypa:message:8:${M}`, JSON.stringify(message(M, "a")));
  const { client, send, logged, errors } = await start(t, store);
  client.on("messageUpdate", () => {
    throw new Error("mistake in the bot");
  });
  send("MESSAGE_UPDATE", message(M, "b"));
  assert.deepEqual(await logged(1), ["a -> b"]);
  await until(() => store.values.get(`aypa:message:8:${M}`).includes('"b"'));
  assert.deepEqual(errors.map((error) => error.message), ["mistake in the bot"]);
});

test("what is in memory is newer than the store", async (t) => {
  const store = slowStore({ wait: 20 });
  store.values.set(`aypa:message:8:${M}`, JSON.stringify(message(M, "very old")));
  store.values.set(`aypa:member:${G}:7`, JSON.stringify(member("7", { nick: "very old", flags: 5 })));
  store.set = async () => {
    await sleep(20);
    throw new Error("full");
  };
  const { send, logged } = await start(t, store);
  send("MESSAGE_CREATE", message(M, "a"));
  send("MESSAGE_UPDATE", message(M, "b"));
  send("MESSAGE_DELETE", gone(M));
  assert.deepEqual(await logged(3), ["create a", "a -> b", "deleted b"]);
  const { flags: _, ...partial } = member("7", { nick: "A" });
  send("GUILD_MEMBER_ADD", { ...partial, guild_id: G });
  send("GUILD_MEMBER_UPDATE", { ...partial, nick: "B", guild_id: G });
  send("GUILD_MEMBER_REMOVE", { user: user("7"), guild_id: G });
  assert.deepEqual(await logged(3), ["joined A", "A -> B, muted: false", "left B"]);
});

test("a file: known after a restart, and forgotten after its time", { skip: !process.getBuiltinModule("node:sqlite") && "Node.js 22.13 or newer" }, async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "aypa-"));
  const path = join(folder, "new", "cache.sqlite");
  const file = cacheFile(path);
  assert.ok(!existsSync(path), "only made when it is needed");
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  assert.equal(file.get("a"), undefined);
  const saved = [file.set("a", "1", 60), file.set("b", "2", 60), file.set("c", "3", 0.02), file.delete("b")];
  assert.deepEqual([file.get("a"), file.get("b")], ["1", undefined]);
  await Promise.all(saved);
  await sleep(40);
  assert.deepEqual(["a", "b", "c"].map((key) => file.get(key)), ["1", undefined, undefined]);
  // Closing writes what is not in the file yet.
  void file.set("d", "4", 60);
  file.close();
  const again = cacheFile(path);
  assert.deepEqual(["a", "d"].map((key) => again.get(key)), ["1", "4"]);

  const bot = await start(t, again);
  bot.send("MESSAGE_CREATE", message(M, "kept"));
  await bot.logged(1);
  bot.client.close();
  await sleep(20);
  again.close();
  const next = cacheFile(path);
  const later = await start(t, next);
  later.send("MESSAGE_DELETE", gone(M));
  assert.deepEqual(await later.logged(1), ["deleted kept"]);
  later.client.close();
  await sleep(20);
  next.close();
  // A folder cannot be opened as a file. Nothing may pile up in memory then.
  const broken = cacheFile(folder);
  assert.throws(() => broken.get("a"), /Could not open/);
  await assert.rejects(broken.set("a", "1", 60), /Could not open/);
  assert.throws(() => broken.get("a"), /Could not open/);
});

test("wrong stores are refused", () => {
  const make = (cache) => () => new Client("t", { intents: ["guilds", "guildMembers", "guildMessages"], cache });
  assert.throws(make({ store: slowStore() }), /needs "cache.members" or "cache.messages"/);
  assert.throws(make({ messages: 5, store: { get() {} } }), /Missing: set, delete/);
  assert.throws(make({ messages: 5, store: new Map(), storeDays: 0 }), /above 0/);
});
