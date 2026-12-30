import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client, Webhook } from "../dist/index.js";
import { testBot } from "../dist/testing/index.js";

const start = async (t, options, build = () => {}) => {
  const client = new Client("t", { intents: ["guilds", "guildMessages", "messageContent"] });
  build(client);
  const bot = await testBot(client, options);
  t.after(() => bot.close());
  return { client, bot, guild: client.guilds.get(bot.guildId), channel: client.channels.get(bot.channel.id) };
};

test("webhooks post, change and delete", async (t) => {
  const { client, bot, guild, channel } = await start(t);
  const webhook = await channel.createWebhook({ name: "Log" });
  const sent = await webhook.send({ content: "hi", username: "Ben", files: [{ name: "a.txt", data: "a" }] });
  assert.deepEqual(bot.messages.map(({ content }) => content), ["hi"]);
  const seen = await channel.fetchMessage(sent.id);
  assert.deepEqual([seen.author.username, seen.webhookId], ["Ben", webhook.id]);
  await webhook.editMessage(sent.id, "changed");
  assert.equal((await webhook.fetchMessage(sent.id)).content, "changed");
  await webhook.deleteMessage(sent.id);
  await assert.rejects(webhook.fetchMessage(sent.id), { code: 10008 });
  await assert.rejects(webhook.send(""), { code: 50006 });

  assert.equal((await webhook.edit({ name: "News" })).name, "News");
  assert.deepEqual((await guild.fetchWebhooks()).map(({ name }) => name), ["News"]);
  assert.equal((await channel.fetchWebhooks()).length, 1);
  assert.equal((await client.fetchWebhook(webhook.id)).name, "News");
  await webhook.delete();
  await assert.rejects(client.fetchWebhook(webhook.id), { code: 10015 });
  await assert.rejects(webhook.send("x"), { code: 10015 });
});

test("webhooks from a URL work too, in posts as well", async (t) => {
  const { bot, guild } = await start(t);
  const { url } = bot.addWebhook({ name: "Site" });
  const { id } = await new Webhook(url).send("from outside");
  assert.equal(bot.messages.at(-1).content, "from outside");
  assert.equal(typeof id, "string");
  await assert.rejects(new Webhook(url.replace(/.$/, "_")).send("x"), /was not sent, because this is a test/);

  const forum = await guild.createChannel({ name: "f", type: "forum" });
  const webhook = await forum.createWebhook({ name: "w" });
  await assert.rejects(webhook.send("x"), { code: 220001 });
  const first = await webhook.send({ content: "one", threadName: "Post" });
  assert.equal((await webhook.fetchMessage(first.id, first.channelId)).content, "one");
  await webhook.send({ content: "two", threadId: first.channelId });
  // Discord only finds messages in threads with the ID of the thread.
  await assert.rejects(webhook.fetchMessage(first.id), { code: 10008 });
});

test("invites", async (t) => {
  const { client, bot, guild, channel } = await start(t);
  const invite = await channel.createInvite({ maxUses: 3 });
  assert.equal(invite.maxUses, 3);
  assert.equal((await channel.createInvite({ maxUses: 3 })).code, invite.code);
  const fetched = await client.fetchInvite(invite.code);
  assert.deepEqual([fetched.channelId, fetched.guildId, fetched.uses], [channel.id, bot.guildId, null]);
  assert.ok(fetched.memberCount > 0);
  assert.equal((await guild.fetchInvites()).length, 1);
  await invite.delete();
  assert.deepEqual(await channel.fetchInvites(), []);
  await assert.rejects(client.fetchInvite(invite.code), { code: 10006 });
});

test("webhooks and invites need permissions", async (t) => {
  const { guild, channel } = await start(t, { botPermissions: ["ViewChannel", "SendMessages"] });
  for (const run of [() => channel.createWebhook({ name: "x" }), () => guild.fetchWebhooks(), () => channel.createInvite(), () => guild.fetchInvites()]) await assert.rejects(run(), { code: 50013 });
});

test("Activities", async (t) => {
  const { client, bot } = await start(t, undefined, (c) => c.command({ name: "game", description: "d", run: (i) => i.launchActivity() }));
  const reply = await bot.command("game");
  const running = await client.fetchActivity(reply.activityId);
  assert.deepEqual([running.channelId, running.userIds], [bot.channel.id, [bot.tester.id]]);
  const other = bot.addActivity({ members: [bot.owner, bot.tester] });
  assert.equal((await client.fetchActivity(other)).userIds.length, 2);
  bot.endActivity(other);
  assert.equal(await client.fetchActivity(other), null);
});

test("Discord's notice after pinning is there, but not among what the bot sent", async (t) => {
  const { bot, channel } = await start(t);
  const message = await channel.send("x");
  await message.pin();
  await message.pin();
  assert.deepEqual((await channel.fetchMessages()).map(({ raw }) => raw.type), [6, 0]);
  assert.equal(bot.messages.length, 1);
});

test("files by their path arrive with their content", async (t) => {
  const { bot, channel } = await start(t);
  const folder = mkdtempSync(path.join(os.tmpdir(), "aypa-"));
  t.after(() => rmSync(folder, { recursive: true }));
  writeFileSync(path.join(folder, "a.txt"), "hello");
  const message = await channel.send({ files: [{ path: path.join(folder, "a.txt"), description: "Words", spoiler: true }] });
  const [file] = bot.messages[0].files;
  assert.deepEqual([file.name, String(file.data), file.description], ["a.txt", "hello", "Words"]);
  assert.deepEqual([message.attachments[0].description, message.attachments[0].flags], ["Words", 8]);
  await assert.rejects(channel.send({ files: [{ path: path.join(folder, "none") }] }), /Cannot read the file/);
});
