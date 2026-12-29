import test from "node:test";
import assert from "node:assert/strict";
import { button, Client, Member, Message, row, User } from "../dist/index.js";
import { testBot } from "../dist/testing/index.js";

const ALL = ["guilds", "guildMembers", "guildMessages", "messageContent", "guildMessageReactions", "directMessages", "directMessageReactions"];
const start = async (t, options, botOptions) => {
  const client = new Client("t", { intents: ALL, ...options });
  const bot = await testBot(client, botOptions);
  t.after(() => bot.close());
  return { client, bot, guild: client.guilds.get(bot.guildId), channel: client.channels.get(bot.channel.id) };
};
const file = (name) => ({ name, data: Buffer.from(name) });
const later = () => new Promise((resolve) => setImmediate(resolve));

test("a message tells its reactions, mentions, stickers and kind", async (t) => {
  const { client, bot, guild, channel } = await start(t);
  const role = bot.addRole({ name: "Helper" });
  let got;
  client.on("messageCreate", (message) => void (got = message));
  await bot.message(`<@${bot.owner.id}> <@&${role.id}> <#${channel.id}> <#${channel.id}> <@999>`);
  const { mentions } = got;
  assert.deepEqual(mentions.users.map(({ id }) => id), [bot.owner.id]);
  assert.ok(mentions.members[0] instanceof Member);
  assert.deepEqual([mentions.members[0].id, mentions.members[0].guildId], [bot.owner.id, guild.id]);
  assert.deepEqual([mentions.roleIds, mentions.channelIds, mentions.everyone], [[role.id], [channel.id], false]);
  assert.deepEqual([got.type, got.system, got.pinned, got.webhookId, got.reactions, got.stickers], ["default", false, false, null, [], []]);

  await got.react("👍");
  await bot.react(got, "👍");
  await bot.react(got, "party:123456789012345678", { isSuper: true });
  const now = await channel.fetchMessage(got.id);
  assert.deepEqual(now.reactions, [
    { emoji: "👍", count: 2, superCount: 0, mine: true },
    { emoji: "party:123456789012345678", count: 1, superCount: 1, mine: false },
  ]);
  // Discord leaves the profiles out of messages that were fetched.
  assert.equal(now.mentions.users.length, 1);
  assert.deepEqual(now.mentions.members, []);
  await now.pin();
  assert.ok((await channel.fetchMessage(got.id)).pinned);

  const read = (raw) => new Message(client, { ...got.raw, ...raw });
  assert.deepEqual([read({ type: 7 }).type, read({ type: 7 }).system], ["join", true]);
  assert.deepEqual([read({ type: 19 }).type, read({ type: 19 }).system], ["reply", false]);
  assert.deepEqual([read({ type: 9999 }).type, read({ type: 9999 }).system], [null, true]);
  assert.equal(read({ webhook_id: "5" }).webhookId, "5");
  assert.equal(read({ webhook_id: "5", application_id: "6" }).webhookId, "5");
  assert.equal(read({ webhook_id: "6", application_id: "6" }).webhookId, null);
  assert.deepEqual(read({ sticker_items: [{ id: "1", name: "Wave", format_type: 1 }, { id: "2", name: "Gif", format_type: 4 }] }).stickers, [
    { id: "1", name: "Wave", url: "https://cdn.discordapp.com/stickers/1.png" },
    { id: "2", name: "Gif", url: "https://media.discordapp.net/stickers/2.gif" },
  ]);
});

test("an edit can keep some of the files", async (t) => {
  const { bot, channel } = await start(t);
  const sent = await channel.send({ content: "x", files: [file("a.txt"), file("b.txt"), file("c.txt")] });
  const names = async () => (await channel.fetchMessage(sent.id)).attachments.map(({ filename }) => filename);
  const [a, b, c] = sent.attachments;
  await sent.edit({ keepFiles: [a.id, c.id] });
  assert.deepEqual(await names(), ["a.txt", "c.txt"]);
  assert.deepEqual(bot.messages[0].files.map(({ name }) => name), ["a.txt", "c.txt"]);
  await sent.edit({ keepFiles: [c.id], files: [file("d.txt")] });
  assert.deepEqual(bot.requestsTo("PATCH", "/channels/*/messages/*").at(-1).body.attachments, [{ id: c.id }, { id: 0, filename: "d.txt" }]);
  assert.deepEqual(await names(), ["c.txt", "d.txt"]);
  await sent.edit("only the text");
  assert.deepEqual(await names(), ["c.txt", "d.txt"]);
  await assert.rejects(sent.edit({ keepFiles: [b.id] }), { code: 50035 });
  await sent.edit({ files: [file("e.txt")] });
  assert.deepEqual(await names(), ["e.txt"]);
  await sent.edit({ keepFiles: [] });
  assert.deepEqual(await names(), []);
  await assert.rejects(async () => channel.send({ content: "x", keepFiles: ["1"] }), /only for edits/);
});

test("the previews of someone else's message can be hidden", async (t) => {
  const { bot } = await start(t);
  const message = await bot.message("https://example.com");
  const hidden = await message.hidePreviews();
  assert.equal(hidden.raw.flags, 4);
  assert.deepEqual(bot.requestsTo("PATCH", "/channels/*/messages/*")[0].body, { flags: 4 });
  assert.equal((await hidden.hidePreviews(false)).raw.flags, 0);
  const { bot: weak } = await start(t, {}, { botPermissions: ["ViewChannel", "SendMessages"] });
  await assert.rejects((await weak.message("x")).hidePreviews(), { code: 50013 });
});

test("changing one flag keeps the others", async (t) => {
  const { client, bot, channel } = await start(t);
  const silent = await channel.send({ content: "https://example.com", silent: true });
  const hidden = await silent.hidePreviews();
  assert.equal(bot.requests.at(-1).body.flags, 4100);
  await hidden.hidePreviews(false);
  assert.equal(bot.requests.at(-1).body.flags, 4096);
  const rejoined = new Member(client, bot.guildId, { ...bot.tester.raw, flags: 1 });
  await rejoined.edit({ bypassesVerification: true });
  assert.equal(bot.requests.at(-1).body.flags, 5);
  await new Member(client, bot.guildId, { ...bot.tester.raw, flags: 5 }).edit({ bypassesVerification: false });
  assert.equal(bot.requests.at(-1).body.flags, 1);
});

test("answers and webhooks can keep some of their files too", async (t) => {
  const { client, bot } = await start(t);
  const ids = ({ attachments }) => attachments.map(({ id }) => id);
  client.command({
    name: "files",
    description: "x",
    async run(interaction) {
      await interaction.reply({ content: "x", files: [file("a.txt"), file("b.txt"), file("c.txt")], components: [row(button({ id: "x", label: "X" }))] });
      const message = await interaction.editReply("y");
      await interaction.editReply({ keepFiles: ids(message).slice(0, 2) });
      const click = await interaction.waitForClick();
      await click.update({ content: "y", keepFiles: ids(click.message).slice(1), files: [file("d.txt")] });
    },
  });
  const reply = await bot.command("files");
  await bot.click("X", { on: reply });
  assert.deepEqual(reply.message.files.map(({ name }) => name), ["b.txt", "d.txt"]);

  bot.answer("GET", "/webhooks/*", { id: "1", type: 1, name: "x", channel_id: "6", token: "t" });
  bot.answer("PATCH", "/webhooks/*/*/messages/*", { id: "5", channel_id: "6", attachments: [] });
  await (await client.fetchWebhook("1")).editMessage("5", { keepFiles: ["7"] });
  assert.deepEqual(bot.requests.at(-1).body.attachments, [{ id: "7" }]);
});

test("fetchMessages goes on for as long as it has to, in both directions", async (t) => {
  const { bot, channel } = await start(t);
  const ids = [];
  for (let i = 0; i < 250; i++) ids.push((await channel.send(String(i))).id);
  const read = async (options) => (await channel.fetchMessages(options)).map(({ content }) => Number(content));
  const range = (from, to) => Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => (from > to ? from - i : from + i));
  assert.deepEqual(await read({ limit: 230 }), range(249, 20));
  assert.equal(bot.requestsTo("GET", "/channels/*/messages").length, 3);
  assert.deepEqual(await read({ limit: 1000 }), range(249, 0));
  assert.deepEqual(await read({ limit: 150, before: ids[200] }), range(199, 50));
  assert.deepEqual(await read({ limit: 150, after: ids[9] }), range(159, 10));
  assert.deepEqual(await read({ limit: 1000, after: ids[9] }), range(249, 10));
  assert.deepEqual(await read({ limit: 3, after: ids[9] }), [12, 11, 10]);
  assert.equal((await read()).length, 50);
  await assert.rejects(read({ limit: 101, around: ids[5] }), /"before" or "after"/);
  await assert.rejects(read({ limit: 101, before: ids[50], after: ids[5] }), /"before" or "after"/);
});

test("purge deletes only what fits, and counts only that", async (t) => {
  const { bot, channel } = await start(t);
  const spammer = bot.addMember({ name: "spammer" });
  const old = await channel.send("kept");
  for (let i = 0; i < 120; i++) await bot.message(i % 2 ? "spam" : "fine", { by: i % 2 ? spammer : bot.tester });
  const left = async () => (await channel.fetchMessages({ limit: 1000 })).map(({ content }) => content);
  bot.requests.length = 0;
  assert.equal(await channel.purge({ limit: 40, userId: spammer.id, reason: "spam" }), 40);
  assert.equal((await left()).filter((content) => content === "spam").length, 20);
  assert.equal(bot.requestsTo("POST", "/channels/*/messages/bulk-delete")[0].reason, "spam");
  // More than there are.
  assert.equal(await channel.purge({ limit: 500, filter: (message) => message.content === "spam" }), 20);
  assert.equal(await channel.purge({ limit: 500, after: old.id }), 60);
  assert.deepEqual(await left(), ["kept"]);
  // A single message goes another way at Discord.
  assert.equal(await channel.purge({ limit: 5 }), 1);
  assert.equal(await channel.purge({ limit: 5 }), 0);
  await assert.rejects(channel.purge({ limit: 0 }), /above 0/);
  await assert.rejects(channel.purge({}), /above 0/);
});

test("purge stops at old messages and leaves out those that nobody can delete", async (t) => {
  const { bot, channel } = await start(t);
  const id = (days, i = 0) => String(((BigInt(Date.now() - days * 86_400_000) - 1_420_070_400_000n) << 22n) + BigInt(i));
  const author = bot.tester.raw.user;
  const base = { channel_id: channel.id, author, content: "x", type: 0, mentions: [], mention_roles: [], attachments: [], embeds: [] };
  bot.answer("GET", "/channels/*/messages", [
    { ...base, id: id(0, 3) },
    { ...base, id: id(0, 2), type: 21 },
    { ...base, id: id(1, 1) },
    { ...base, id: id(15) },
  ]);
  bot.answer("POST", "/channels/*/messages/bulk-delete", undefined);
  assert.equal(await channel.purge({ limit: 10 }), 2);
  assert.equal(bot.requestsTo("POST", "/channels/*/messages/bulk-delete")[0].body.messages.length, 2);
});

test("collectClicks gets every click, also while the function is busy", async (t) => {
  const { client, bot } = await start(t);
  let result;
  const other = [];
  client.component("in", (click) => (other.push(click.user.id), click.reply("later")));
  client.command({
    name: "game",
    description: "x",
    async run(interaction) {
      await interaction.reply({ content: "Play", components: [row(button({ id: "in", label: "In" }), button({ id: "end", label: "End" }))] });
      result = await interaction.collectClicks(
        async (click, stop) => {
          await later();
          if (click.customId === "end") {
            await click.update({ content: "Over", components: [] });
            return stop();
          }
          await click.reply({ content: `Welcome ${click.user.username}`, ephemeral: true });
        },
        { anyone: true, seconds: 30, filter: (click) => click.user.id !== bot.owner.id },
      );
    },
  });
  const reply = await bot.command("game");
  const people = ["a", "b", "c"].map((name) => bot.addMember({ name }));
  const answers = await Promise.all(people.map((by) => bot.click("In", { on: reply, by })));
  assert.deepEqual(answers.map(({ content }) => content), ["Welcome a", "Welcome b", "Welcome c"]);
  // What the filter leaves out goes on to the normal handler.
  assert.equal((await bot.click("In", { on: reply, by: bot.owner })).content, "later");
  assert.deepEqual(other, [bot.owner.id]);
  assert.equal(result, undefined);
  await bot.click("End", { on: reply });
  assert.equal(reply.content, "Over");
  assert.deepEqual(result.map((click) => click.customId), ["in", "in", "in", "end"]);
});

test("collectClicks ends by itself, with close(), and an error does not end it", async (t) => {
  const { client, bot, channel } = await start(t);
  const components = [row(button({ id: "x", label: "X" }))];
  const message = await channel.send({ content: "y", components });
  let runs = 0;
  const collected = message.collectClicks(() => {
    runs++;
    throw new Error("broken");
  }, { userId: bot.tester.id, seconds: 3 });
  await assert.rejects(bot.click("X"), /broken/);
  await assert.rejects(bot.click("X"), /broken/);
  await bot.click("X", { by: bot.owner });
  assert.equal((await collected).length, 2);
  await bot.click("X");
  assert.equal(runs, 2);
  await assert.rejects(message.collectClicks(() => {}, { seconds: 0 }), /"seconds"/);
  const open = message.collectClicks(() => {});
  client.close();
  assert.deepEqual(await open, []);
});

test("only the person who used the command counts by default, and typed commands need a reply", async (t) => {
  const { client, bot } = await start(t, { prefix: "!" });
  const seen = [];
  let limit;
  client.command({
    name: "mine",
    description: "x",
    typed: true,
    async run(interaction) {
      limit = interaction.uploadLimit;
      await assert.rejects(interaction.collectClicks(() => {}), /no reply/);
      await interaction.reply({ content: "x", components: [row(button({ id: "x", label: "X" }))] });
      await interaction.collectClicks((click, stop) => (seen.push(click.user.id), click.reply("ok"), stop()));
    },
  });
  const reply = await bot.command("mine");
  assert.equal(limit, 20 * 1024 * 1024);
  await bot.click("X", { on: reply, by: bot.owner });
  await bot.click("X", { on: reply });
  assert.deepEqual(seen, [bot.tester.id]);
  await bot.message("!mine");
  assert.equal(limit, null);
  await bot.click("X");
  assert.equal(seen.length, 2);
});

test("waitForReaction waits for people, one person or one emoji", async (t) => {
  const { client, bot, channel } = await start(t);
  const message = await channel.send("React!");
  const other = await channel.send("other");
  const first = message.waitForReaction();
  await message.react("👍");
  await bot.event("MESSAGE_REACTION_ADD", { user_id: client.user.id, channel_id: channel.id, message_id: message.id, guild_id: bot.guildId, emoji: { id: null, name: "👍" } });
  await bot.react(message, "👍", { by: bot.addMember({ name: "robot", bot: true }) });
  await bot.react(other, "👍");
  await bot.react(message, "👎", { isSuper: true });
  const got = await first;
  assert.deepEqual([got.userId, got.emoji, got.isSuper, got.member.id], [bot.tester.id, "👎", true, bot.tester.id]);

  // The heart has an invisible sign at the end in some places, and the name of a custom emoji can change.
  const heart = message.waitForReaction({ emoji: "❤️", userId: bot.owner.id });
  const custom = message.waitForReaction({ emoji: "<:old:123456789012345678>" });
  await bot.react(message, "❤");
  await bot.react(message, "❤", { by: bot.owner });
  await bot.react(message, "new:123456789012345678");
  assert.equal((await heart).userId, bot.owner.id);
  assert.equal((await custom).emoji, "new:123456789012345678");
  assert.equal(await message.waitForReaction({ seconds: 0.02 }), undefined);

  const { bot: deaf } = await start(t, { intents: ["guilds", "guildMessages"] });
  const unheard = await deaf.client.channels.get(deaf.channel.id).send("x");
  await assert.rejects(unheard.waitForReaction(), /guildMessageReactions/);
  await assert.rejects(deaf.react(unheard, "👍"), /guildMessageReactions/);
});

test("users and members show decorations, banners and boosts", async (t) => {
  const { client, bot, guild } = await start(t, { cache: { members: true } });
  const { raw } = bot.tester;
  const decoration = { asset: "a_1", sku_id: "2" };
  const url = "https://cdn.discordapp.com/avatar-decoration-presets/a_1.png";
  assert.equal(new User({ ...raw.user, avatar_decoration_data: decoration }).avatarDecorationURL, url);
  const plain = new Member(client, guild.id, raw);
  assert.deepEqual([plain.avatarDecorationURL, plain.bannerURL, plain.boostingSince, plain.pending, plain.bypassesVerification], [null, null, null, false, false]);
  const full = new Member(client, guild.id, { ...raw, avatar_decoration_data: decoration, banner: "a_b", premium_since: "2026-01-02T00:00:00.000Z", pending: true, flags: 4 });
  assert.equal(full.avatarDecorationURL, url);
  assert.equal(full.bannerURL, `https://cdn.discordapp.com/guilds/${guild.id}/users/${full.id}/banners/a_b.gif`);
  assert.deepEqual([full.boostingSince.getUTCFullYear(), full.pending, full.bypassesVerification], [2026, true, true]);
});

test("edit changes several things of a member at once", async (t) => {
  const { bot } = await start(t);
  const role = bot.addRole({ name: "A", position: 5 });
  const higher = bot.addRole({ name: "B", position: 6 });
  const member = await bot.tester.edit({ nickname: "Nick", roleIds: [role.id, higher.id], timeoutMinutes: 5, bypassesVerification: true, reason: "why" });
  assert.deepEqual([member.nickname, member.bypassesVerification, member.roles.map(({ name }) => name)], ["Nick", true, ["B", "A"]]);
  assert.ok(member.timedOutUntil);
  const [request] = bot.requestsTo("PATCH", "/guilds/*/members/*");
  assert.equal(request.reason, "why");
  assert.deepEqual(Object.keys(request.body).sort(), ["communication_disabled_until", "flags", "nick", "roles"]);
  const back = await member.edit({ nickname: null, timeoutMinutes: null, bypassesVerification: false, voiceChannelId: null });
  assert.deepEqual([back.nickname, back.timedOutUntil, back.bypassesVerification], [null, null, false]);
  assert.equal(bot.requests.at(-1).body.channel_id, null);
  await assert.rejects(member.edit({ timeoutMinutes: 0 }), /between 0 and 40320/);
  await assert.rejects(member.timeout({ minutes: 99999 }), /between 0 and 40320/);
});

test("roles know their bot, the boosters and their members", async (t) => {
  const { client, bot, guild } = await start(t, { cache: { members: true } });
  const role = bot.addRole({ name: "A" });
  bot.addMember({ name: "one", roles: [role] });
  assert.deepEqual(role.members.map(({ user }) => user.username), ["one"]);
  assert.equal(guild.roles.get(guild.id).members.length, guild.members.size);
  const own = guild.me.roles[0];
  assert.deepEqual([own.botId, own.isBoosterRole, role.botId, role.isBoosterRole], [client.user.id, false, null, false]);
  bot.answer("GET", "/guilds/*/roles/*", { ...role.raw, tags: { premium_subscriber: null } });
  assert.ok((await guild.fetchRole(role.id)).isBoosterRole);
});

test("servers show boosts and features, and Community goes on and off", async (t) => {
  const { client, bot, guild, channel } = await start(t);
  assert.deepEqual([guild.boostLevel, guild.boostCount, guild.features, guild.community, guild.vanityCode, guild.inviteBackgroundURL], [0, 0, [], false, null, null]);
  await bot.event("GUILD_UPDATE", { ...guild.raw, roles: [...guild.roles.values()].map(({ raw }) => raw), premium_tier: 2, premium_subscription_count: 7, vanity_url_code: "aypa", splash: "s" });
  const boosted = client.guilds.get(guild.id);
  assert.deepEqual([boosted.boostLevel, boosted.boostCount, boosted.vanityCode], [2, 7, "aypa"]);
  assert.equal(boosted.inviteBackgroundURL, `https://cdn.discordapp.com/splashes/${guild.id}/s.png`);

  // Something else was turned on that this object does not know about.
  bot.answer("GET", "/guilds/*", { ...guild.raw, roles: [], features: ["NEWS"] });
  const on = await guild.edit({ community: true, rulesChannelId: channel.id, updatesChannelId: channel.id, boostBar: true });
  assert.ok(on.community);
  assert.deepEqual(on.features, ["NEWS", "COMMUNITY"]);
  assert.equal(bot.requests.at(-1).body.premium_progress_bar_enabled, true);
  bot.answer("GET", "/guilds/*", { ...guild.raw, roles: [], features: ["NEWS", "COMMUNITY"] });
  assert.deepEqual((await on.edit({ community: false })).features, ["NEWS"]);
  await guild.edit({ name: "New" });
  assert.equal(bot.requests.at(-1).body.features, undefined);

  const { guild: weak } = await start(t, {}, { botPermissions: ["ManageGuild"] });
  await weak.edit({ name: "ok" });
  await assert.rejects(weak.edit({ community: true }), { code: 50013 });
});

test("one role, emoji, sticker, event, webhook, invite and Activity can be fetched", async (t) => {
  const { client, bot, guild } = await start(t);
  const role = bot.addRole({ name: "A" });
  assert.equal((await guild.fetchRole(role.id)).name, "A");
  await assert.rejects(guild.fetchRole("1"), { code: 10011 });
  bot.answer("GET", "/guilds/*/emojis/*", { id: "5", name: "wave", animated: false });
  assert.equal(`${await guild.fetchEmoji("5")}`, "<:wave:5>");
  bot.answer("GET", "/guilds/*/stickers/*", { id: "6", name: "hi", tags: "wave", format_type: 1 });
  assert.equal((await guild.fetchSticker("6")).name, "hi");
  const made = await guild.createScheduledEvent({ name: "Party", location: "Here", startsAt: new Date(Date.now() + 1e6), endsAt: new Date(Date.now() + 2e6) });
  assert.equal((await guild.fetchScheduledEvent(made.id)).name, "Party");
  bot.answer("GET", "/webhooks/*", { id: "7", type: 1, name: "Log", channel_id: "8", token: "secret" });
  const webhook = await client.fetchWebhook("7");
  assert.equal(webhook.raw.name, "Log");
  assert.equal(JSON.stringify(webhook).includes("secret"), false);
  bot.answer("GET", "/invites/*", { code: "x", guild: { id: "9", name: "Other", icon: null }, approximate_member_count: 30, approximate_presence_count: 4 });
  const invite = await client.fetchInvite("x");
  assert.deepEqual([invite.guildName, invite.memberCount, invite.onlineCount], ["Other", 30, 4]);
  bot.answer("GET", "/applications/*/activity-instances/*", { application_id: "1", instance_id: "i-1", launch_id: "2", location: { id: "gc-1", kind: "gc", channel_id: "3", guild_id: "4" }, users: ["5"] });
  assert.deepEqual(await client.fetchActivity("i-1"), { id: "i-1", channelId: "3", guildId: "4", userIds: ["5"] });
  bot.refuse("GET", "/applications/*/activity-instances/*", { status: 404, code: 0, message: "404: Not Found" });
  assert.equal(await client.fetchActivity("i-1"), null);
  bot.refuse("GET", "/applications/*/activity-instances/*");
  await assert.rejects(client.fetchActivity("i-1"), { code: 50013 });
});
