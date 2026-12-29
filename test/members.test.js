// Loading members over the connection, and the limit for what a connection may send.
import test from "node:test";
import assert from "node:assert/strict";
import { Client } from "../dist/index.js";
import { fake, until } from "./fake.js";

const G = "900";
const member = (id) => ({
  user: { id: String(id), username: `user${id}`, discriminator: "0" },
  roles: [],
  joined_at: null,
  flags: 0,
});

async function start(t, options = {}) {
  const server = await fake(() => {}, {
    guilds: [G],
    onIdentify: (connection) => {
      server.ready(connection);
      connection.send(
        0,
        {
          id: G,
          name: "Home",
          owner_id: "1",
          roles: [],
          emojis: [],
          channels: [],
          threads: [],
          members: [],
          presences: [],
          voice_states: [],
          member_count: 3,
        },
        2,
        "GUILD_CREATE",
      );
    },
  });
  const client = new Client("t", { intents: ["guilds", "guildMembers"], rest: { baseURL: server.base }, ...options });
  t.after(() => (client.close(), server.close()));
  await client.connect();
  const connection = server.conns[0];
  const asked = () => connection.got.filter(({ op }) => op === 8).map(({ d }) => d);
  const answer = ({ nonce, guild_id }, ids, index = 0, count = 1, extra) =>
    connection.send(
      0,
      { guild_id, nonce, members: ids.map(member), chunk_index: index, chunk_count: count, ...extra },
      5,
      "GUILD_MEMBERS_CHUNK",
    );
  return { client, guild: client.guilds.get(G), connection, asked, answer };
}

test("all members, in several parts", async (t) => {
  const { guild, asked, answer } = await start(t);
  const loading = guild.loadMembers();
  await until(() => asked().length);
  assert.deepEqual(asked()[0], { guild_id: G, query: "", limit: 0, presences: false, nonce: "aypa-1" });
  answer(asked()[0], [1, 2], 0, 2);
  answer({ guild_id: G, nonce: "other" }, [9]);
  answer(asked()[0], [3], 1, 2);
  assert.deepEqual(
    (await loading).map(({ id }) => id),
    ["1", "2", "3"],
  );
  assert.equal(guild.members.size, 0);
});

test("fills what the bot remembers, with who is online", async (t) => {
  const { guild, asked, answer } = await start(t, {
    intents: ["guilds", "guildMembers", "guildPresences"],
    cache: { members: true, presences: true },
  });
  const loading = guild.loadMembers();
  await until(() => asked().length);
  assert.equal(asked()[0].presences, true);
  answer(asked()[0], [1, 2], 0, 1, { presences: [{ user: { id: "2" }, status: "online", activities: [] }] });
  const [first] = await loading;
  assert.equal(guild.members.get("1"), first);
  assert.equal(guild.members.get("2").presence.status, "online");
});

test("some members, 100 at a time and each only once", async (t) => {
  const { guild, asked, answer } = await start(t, { intents: ["guilds"] });
  const ids = Array.from({ length: 150 }, (_, i) => String(i + 1));
  const loading = guild.loadMembers({ userIds: [...ids, "1"] });
  await until(() => asked().length === 1);
  assert.deepEqual(asked()[0].user_ids, ids.slice(0, 100));
  answer(asked()[0], [1]);
  await until(() => asked().length === 2);
  assert.deepEqual(asked()[1].user_ids, ids.slice(100));
  answer(asked()[1], [], 0, 1, { not_found: ids.slice(100) });
  assert.equal((await loading).length, 1);
  assert.deepEqual(await guild.loadMembers({ userIds: [] }), []);
});

test("asks again after Discord's limit", async (t) => {
  const { guild, asked, answer, connection } = await start(t);
  const loading = guild.loadMembers();
  await until(() => asked().length);
  connection.send(0, { opcode: 8, retry_after: 0.05, meta: { guild_id: G, nonce: "aypa-1" } }, 5, "RATE_LIMITED");
  await until(() => asked().length === 2);
  answer(asked()[1], [1]);
  assert.equal((await loading).length, 1);
});

test("clear errors", async (t) => {
  const { client, guild, asked } = await start(t);
  const waiting = guild.loadMembers();
  await until(() => asked().length);
  client.close();
  await assert.rejects(waiting, /closed while loading/);
  await assert.rejects(guild.loadMembers(), /not connected/);
  const { guild: other } = await start(t, { intents: ["guilds"] });
  await assert.rejects(other.loadMembers(), /guildMembers intent/);
});

test("Discord's limit of 120 per minute is never reached, and voice goes first", async (t) => {
  const { client, guild, asked, connection } = await start(t);
  const failed = [];
  for (let i = 0; i < 150; i++)
    guild.loadMembers({ userIds: [String(i)] }).catch((error) => failed.push(error.message));
  client.sendVoiceState(G, "8", {});
  await until(() => connection.got.some(({ op }) => op === 4));
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.equal(asked().length, 80);
  // What was still in line fails when the connection is lost, instead of waiting forever.
  connection.ws.close(4000);
  await until(() => failed.length === 70);
  assert.match(failed[0], /connection to Discord was lost/);
});
