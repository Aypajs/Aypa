import test from "node:test";
import assert from "node:assert/strict";
import { Client, Presence, User } from "../dist/index.js";
import { testBot } from "../dist/testing/index.js";

const start = async (t, options) => {
  const client = new Client("t", { intents: ["guilds", "guildMessages", "messageContent"] });
  const bot = await testBot(client, options);
  t.after(() => bot.close());
  return { client, bot, guild: client.guilds.get(bot.guildId), channel: client.channels.get(bot.channel.id) };
};

/** What Discord sends with a server, and the cache keeps elsewhere. */
const lists = { roles: [], emojis: [], stickers: [] };

test("badges, color and nameplate of a person", () => {
  const user = new User({ id: "1", username: "a", public_flags: (1 << 6) | (1 << 9) | (1 << 22), accent_color: 0x439cfb, collectibles: { nameplate: { asset: "nameplates/x/", label: "X", palette: "berry" } } });
  assert.deepEqual(user.badges, ["bravery", "earlySupporter"]);
  assert.equal(user.accentColor, 0x439cfb);
  assert.deepEqual(user.nameplate, { color: "berry", path: "nameplates/x/" });
  const plain = new User({ id: "1", username: "a", collectibles: null });
  assert.deepEqual([plain.badges, plain.accentColor, plain.nameplate], [[], null, null]);
  assert.equal(new User({ id: "1", username: "a", accent_color: 0 }).accentColor, 0);
});

test("pictures and party of an activity", () => {
  const read = (activity) => new Presence("1", { user: { id: "1" }, status: "online", client_status: {}, activities: [{ name: "x", type: 0, created_at: 1, ...activity }] }).activities[0];
  const game = read({ application_id: "9", assets: { large_image: "123", large_text: "Map", small_image: "mp:external/a/https/b.c/d.png" }, party: { size: [2, 5] } });
  assert.deepEqual(game.largeImage, { url: "https://cdn.discordapp.com/app-assets/9/123.png", text: "Map" });
  assert.deepEqual(game.smallImage, { url: "https://media.discordapp.net/external/a/https/b.c/d.png", text: null });
  assert.deepEqual(game.party, { size: 2, max: 5 });
  assert.equal(read({ assets: { large_image: "spotify:ab67" } }).largeImage.url, "https://i.scdn.co/image/ab67");
  assert.deepEqual(read({ application_id: "9", assets: { large_image: "twitch:someone" } }).largeImage, { url: null, text: null });
  assert.equal(read({ party: { id: "1" } }).party, null);
});

test("reads every setting of a server that can be changed", async (t) => {
  const { guild } = await start(t);
  const settings = { mediaFilter: "membersWithoutRoles", notifications: "mentions", afkMinutes: 5, boostBar: true, updatesChannelId: "7", alertsChannelId: "8" };
  Object.assign(guild.raw, { explicit_content_filter: 1, default_message_notifications: 1, afk_timeout: 300, premium_progress_bar_enabled: true, public_updates_channel_id: "7", safety_alerts_channel_id: "8", mfa_level: 1 });
  for (const [name, value] of Object.entries(settings)) assert.equal(guild[name], value, name);
  assert.equal(guild.moderatorsNeed2FA, true);
});

test("changes only the system messages that you name", async (t) => {
  const { bot, guild } = await start(t);
  // The object of the bot is old: Discord has another setting by now.
  bot.answer("GET", "/guilds/*", { ...guild.raw, ...lists, system_channel_flags: 0b1010, features: ["NEWS"] });
  bot.answer("PATCH", "/guilds/*", ({ body }) => ({ ...guild.raw, ...lists, ...body }));
  const changed = await guild.edit({ systemMessages: { boosts: true, tips: false } });
  assert.deepEqual(bot.requestsTo("PATCH", "/guilds/*")[0].body, { system_channel_flags: 0b1100 });
  assert.deepEqual(changed.systemMessages, { joins: true, boosts: true, tips: false, waveButtons: false, subscriptions: true, subscriptionButtons: true });
  await guild.edit({ community: true, systemMessages: { joins: false } });
  assert.equal(bot.requestsTo("GET", "/guilds/*").length, 2);
  assert.deepEqual(bot.requestsTo("PATCH", "/guilds/*")[1].body, { features: ["NEWS", "COMMUNITY"], system_channel_flags: 0b1011 });
  await assert.rejects(guild.edit({ systemMessages: { join: false } }), /Unknown system message "join"/);
});

test("fetches one rule and one sound", async (t) => {
  const { bot, guild } = await start(t);
  bot.answer("GET", "/guilds/*/auto-moderation/rules/*", { id: "5", guild_id: guild.id, name: "No links", enabled: true, event_type: 1, trigger_type: 1, trigger_metadata: {}, actions: [], exempt_roles: [], exempt_channels: [], creator_id: "1" });
  bot.answer("GET", "/guilds/*/soundboard-sounds/*", { sound_id: "6", name: "Quack", volume: 1, emoji_id: null, emoji_name: null, available: true, guild_id: guild.id });
  assert.equal((await guild.fetchAutoModRule("5")).name, "No links");
  assert.equal((await guild.fetchSound("6")).name, "Quack");
});

test("the first message of a thread and of a post", async (t) => {
  const { bot, guild, channel } = await start(t);
  const message = await channel.send("start");
  const thread = await message.startThread({ name: "t" });
  assert.equal((await thread.fetchFirstMessage()).content, "start");
  await message.delete();
  assert.equal(await thread.fetchFirstMessage(), null);
  const alone = await channel.createThread({ name: "alone" });
  assert.equal(await alone.fetchFirstMessage(), null);
  // Discord only writes a notice about it, which has the same ID.
  const notice = await channel.fetchMessage(alone.id);
  assert.deepEqual([notice.type, notice.content], ["threadCreated", "alone"]);
  assert.equal(bot.messages.length, 0);
  const hidden = await channel.createThread({ name: "private", private: true });
  assert.equal(await hidden.fetchFirstMessage(), null);

  const forum = await guild.createChannel({ name: "help", type: "forum" });
  const post = await forum.createThread({ name: "q", message: { content: "why?", files: [{ name: "a.txt", data: "a" }] } });
  const first = await post.fetchFirstMessage();
  assert.deepEqual([first.content, first.id, first.attachments[0].name ?? first.attachments[0].filename], ["why?", post.id, "a.txt"]);
  await assert.rejects(channel.fetchFirstMessage(), /Only threads and forum posts/);
  // Other errors are not hidden.
  bot.refuse("GET", "/channels/*/messages/*");
  await assert.rejects(post.fetchFirstMessage(), { code: 50013 });
});

test("the archived private threads that the bot is in", async (t) => {
  const { bot, channel } = await start(t);
  bot.answer("GET", "/channels/*/users/@me/threads/archived/private", { threads: [{ id: "5", type: 12, name: "old", parent_id: channel.id }], members: [], has_more: false });
  const threads = await channel.fetchJoinedThreads({ limit: 5, before: "9" });
  assert.deepEqual(threads.map(({ name }) => name), ["old"]);
  assert.deepEqual(bot.requests.at(-1).query, { limit: 5, before: "9" });
});

test("tells when a server has a problem, and when that is over", async (t) => {
  const { client, bot, guild } = await start(t);
  const seen = [];
  for (const event of ["guildUnavailable", "guildAvailable", "guildAdd", "guildRemove"]) client.on(event, ({ id }) => seen.push([event, id]));
  await bot.event("GUILD_DELETE", { id: guild.id, unavailable: true });
  await bot.event("GUILD_DELETE", { id: guild.id, unavailable: true });
  assert.ok(client.guilds.has(guild.id));
  await bot.event("GUILD_CREATE", { ...guild.raw, ...lists, channels: [], members: [], threads: [], voice_states: [], presences: [] });
  await bot.event("GUILD_CREATE", { ...guild.raw, ...lists, channels: [], members: [], threads: [], voice_states: [], presences: [] });
  assert.deepEqual(seen, [["guildUnavailable", guild.id], ["guildAvailable", guild.id]]);
});
