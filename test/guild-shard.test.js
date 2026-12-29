import test from "node:test";
import assert from "node:assert/strict";
import { Client } from "../dist/index.js";
import { testBot } from "../dist/testing/index.js";

test("tests see what was sent, and Discord's rules count there too", async (t) => {
  const client = new Client("t", { intents: ["guilds", "guildMembers"] });
  const bot = await testBot(client);
  t.after(() => bot.close());
  const { shard } = client.guilds.get(bot.guildId);
  assert.equal(shard.id, 0);
  assert.equal(shard.state, "ready");

  const payload = { op: 43, d: { guild_id: bot.guildId, fields: ["status"] } };
  await shard.send(payload);
  assert.deepEqual(bot.payloads, [payload]);

  const members = client.waitFor("raw", { filter: ({ t }) => t === "GUILD_MEMBERS_CHUNK" });
  await shard.send({ op: 8, d: { guild_id: bot.guildId, user_ids: bot.tester.id, nonce: "mine" } });
  const { d } = await members;
  assert.equal(d.nonce, "mine");
  assert.deepEqual(d.members.map(({ user }) => user.id), [bot.tester.id]);

  // Discord would close the connection for each of these.
  for (const op of [0, 1, 2, 6, 7, 9, 10, 11]) await assert.rejects(shard.send({ op, d: null }), /cannot send op/);
  await assert.rejects(shard.send({ op: 31, d: { guild_ids: Array(300).fill(bot.guildId) } }), /up to 4096 bytes/);
  await assert.rejects(shard.send({ t: "x" }), /needs Discord's number/);
  assert.equal(bot.payloads.length, 2);
  bot.clear();
  assert.equal(bot.payloads.length, 0);
});
