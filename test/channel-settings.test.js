import test from "node:test";
import assert from "node:assert/strict";
import { Client, Permissions } from "../dist/index.js";
import { testBot } from "../dist/testing/index.js";

const start = async (t) => {
  const client = new Client("t", { intents: ["guilds", "guildMessages"] });
  const bot = await testBot(client);
  t.after(() => bot.close());
  return { client, bot, guild: client.guilds.get(bot.guildId), channel: client.channels.get(bot.channel.id) };
};

test("voice channels have a sound quality", async (t) => {
  const { bot, guild, channel } = await start(t);
  const voice = await guild.createChannel({ name: "Talk", type: "voice", bitrate: 64, videoQuality: "720p" });
  assert.deepEqual([voice.bitrate, voice.videoQuality], [64, "720p"]);
  const { body } = bot.requestsTo("POST", "/guilds/*/channels")[0];
  assert.deepEqual([body.bitrate, body.video_quality_mode], [64_000, 2]);
  assert.equal((await voice.edit({ videoQuality: "auto", bitrate: 96 })).videoQuality, "auto");
  assert.deepEqual([channel.bitrate, channel.videoQuality], [null, "auto"]);
  await assert.rejects(voice.edit({ bitrate: 64_000 }), /kbit/);
  await assert.rejects(voice.edit({ bitrate: 2 }), { code: 50035 });
});

test("forums have defaults for their posts, and each can be removed", async (t) => {
  const { bot, guild } = await start(t);
  const forum = await guild.createChannel({
    name: "help",
    type: "forum",
    threadSlowmode: 10,
    threadAutoArchive: 4320,
    defaultReaction: "👍",
    postOrder: "activity",
    postLayout: "gallery",
    availableTags: [{ name: "Bug", emoji: "🐛" }],
  });
  const { body } = bot.requestsTo("POST", "/guilds/*/channels")[0];
  assert.deepEqual([body.default_sort_order, body.default_forum_layout, body.default_reaction_emoji], [0, 2, { emoji_id: null, emoji_name: "👍" }]);
  assert.deepEqual([forum.threadSlowmode, forum.threadAutoArchive, forum.defaultReaction, forum.postOrder, forum.postLayout], [10, 4320, "👍", "activity", "gallery"]);
  const custom = await forum.edit({ defaultReaction: "party:123456789012345678", postOrder: "created", postLayout: "list" });
  assert.equal(custom.raw.default_reaction_emoji.emoji_id, "123456789012345678");
  assert.deepEqual([custom.postOrder, custom.postLayout], ["created", "list"]);
  const none = await forum.edit({ defaultReaction: null, postOrder: null, postLayout: null });
  assert.deepEqual([none.defaultReaction, none.postOrder, none.postLayout], [null, null, null]);
  assert.equal(bot.requests.at(-1).body.default_forum_layout, 0);

  const copy = await forum.clone({ name: "help-2", reason: "more" });
  const request = bot.requestsTo("POST", "/guilds/*/channels")[1];
  assert.equal(request.reason, "more");
  assert.equal("id" in request.body.available_tags[0], false);
  assert.notEqual(copy.availableTags[0].id, forum.availableTags[0].id);
  assert.deepEqual([copy.name, copy.type, copy.threadSlowmode, copy.availableTags[0].emoji], ["help-2", "forum", 10, "🐛"]);
  const post = await forum.createThread({ name: "Q", message: "?" });
  assert.equal(post.slowmode, 10);
  assert.deepEqual((await start(t)).channel.children, []);
  assert.deepEqual(forum.children.map(({ id }) => id), [post.id]);
});

test("threads show and change when they are hidden and who can invite", async (t) => {
  const { bot, channel } = await start(t);
  const thread = await channel.createThread({ name: "x", private: true, invitable: false, autoArchive: 60 });
  assert.deepEqual([thread.autoArchive, thread.invitable, thread.messageCount, thread.memberCount], [60, false, 0, 1]);
  const changed = await thread.edit({ autoArchive: 10080, invitable: true });
  assert.deepEqual([changed.autoArchive, changed.invitable], [10080, true]);
  assert.deepEqual(bot.requests.at(-1).body, { auto_archive_duration: 10080, invitable: true });
  assert.deepEqual([channel.autoArchive, channel.invitable, channel.messageCount, channel.memberCount], [null, false, null, null]);
  await assert.rejects(thread.clone(), /not threads/);
  await assert.rejects(thread.syncPermissions(), /Threads use/);
});

test("a copy has the newest settings, and what is named is different", async (t) => {
  const { client, bot, guild, channel } = await start(t);
  await channel.setPermissions(guild.id, { deny: ["SendMessages"] });
  await channel.edit({ topic: "New", slowmode: 5 });
  const copy = await channel.clone({ slowmode: 0, topic: null });
  assert.deepEqual([copy.name, copy.topic, copy.slowmode, copy.position], [channel.name, null, 0, channel.position]);
  assert.deepEqual(copy.permissionOverwrites, client.channels.get(channel.id).permissionOverwrites);
  assert.equal(copy.url, `https://discord.com/channels/${guild.id}/${copy.id}`);
  assert.notEqual(copy.id, channel.id);
  const direct = await bot.tester.send("x");
  await assert.rejects((await client.fetchChannel(direct.channelId)).clone(), /in a server/);
});

test("syncPermissions takes the permissions of the category", async (t) => {
  const { client, guild } = await start(t);
  const category = await guild.createChannel({ name: "Staff", type: "category" });
  await category.setPermissions(guild.id, { deny: ["ViewChannel"] });
  const inside = await guild.createChannel({ name: "in", parentId: category.id, permissionOverwrites: [{ id: guild.id, type: "role", allow: ["ViewChannel"] }] });
  const synced = await inside.syncPermissions("tidy");
  assert.deepEqual(synced.permissionOverwrites, [{ id: guild.id, type: "role", allow: 0n, deny: Permissions.ViewChannel }]);
  assert.deepEqual(client.channels.get(category.id).children.map(({ name }) => name), ["in"]);
  await assert.rejects(category.syncPermissions(), /in no category/);
});

test("a text channel can become an announcement channel", async (t) => {
  const { bot, channel } = await start(t);
  assert.equal((await channel.edit({ type: "announcement" })).type, "announcement");
  assert.deepEqual(bot.requests.at(-1).body, { type: 5 });
});
