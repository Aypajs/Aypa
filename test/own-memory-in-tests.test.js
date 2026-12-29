// "aypa/testing" never uses the real store, and waits for events that need it.
import test from "node:test";
import assert from "node:assert/strict";
import { testBot } from "../dist/testing/index.js";
import { Client } from "../dist/index.js";

test("tests use a store of their own", async (t) => {
  const real = { get: () => assert.fail("used"), set: () => assert.fail("used"), delete: () => assert.fail("used") };
  const client = new Client(undefined, { intents: ["guilds", "guildMembers", "guildMessages", "messageContent"], cache: { members: true, messages: 1, store: real } });
  const bot = await testBot(client);
  t.after(() => bot.close());
  const log = [];
  client.on("messageDelete", ({ message }) => log.push(message?.content));
  const first = await bot.message("first");
  await bot.message("second");
  assert.equal(bot.channel.messages.size, 1);
  await bot.event("MESSAGE_DELETE", { id: first.id, channel_id: bot.channel.id, guild_id: bot.guildId });
  assert.deepEqual(log, ["first"]);
});
