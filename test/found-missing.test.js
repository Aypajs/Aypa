import test from "node:test";
import assert from "node:assert/strict";
import { Client, Permissions } from "../dist/index.js";
import { testBot } from "../dist/testing/index.js";

const P = Permissions;
const start = async (t, options, botOptions) => {
  const client = new Client("t", { intents: ["guilds", "guildMessages", "messageContent"], ...options });
  const bot = await testBot(client, botOptions);
  t.after(() => bot.close());
  return { client, bot, guild: client.guilds.get(bot.guildId) };
};

test("setPermissions changes only what you name, for one role or member", async (t) => {
  const { client, bot, guild } = await start(t);
  const role = bot.addRole({ name: "Helper" });
  const channel = client.channels.get(bot.channel.id);
  await channel.setPermissions(role.id, { allow: ["SendMessages", "AttachFiles"], reason: "why" });
  await channel.setPermissions(guild.id, { deny: ["SendMessages"] });
  // The same object as before, which does not know about the first change. Nothing may be lost.
  await channel.setPermissions(role.id, { deny: ["AttachFiles"], reset: ["SendMessages"], allow: P.EmbedLinks });
  await channel.setPermissions(bot.tester.id, { allow: ["SendMessages"] });
  const now = () => Object.fromEntries(client.channels.get(channel.id).permissionOverwrites.map(({ id, ...rest }) => [id, rest]));
  assert.deepEqual(now(), {
    [role.id]: { type: "role", allow: P.EmbedLinks, deny: P.AttachFiles },
    [guild.id]: { type: "role", allow: 0n, deny: P.SendMessages },
    [bot.tester.id]: { type: "member", allow: P.SendMessages, deny: 0n },
  });
  assert.equal(bot.requestsTo("PUT", "/channels/*/permissions/*")[0].reason, "why");
  assert.ok(bot.tester.can("SendMessages", client.channels.get(channel.id)));

  // The settings can go to another channel as they are.
  const other = await guild.createChannel({ name: "copy", permissionOverwrites: client.channels.get(channel.id).permissionOverwrites });
  assert.deepEqual(other.permissionOverwrites, client.channels.get(channel.id).permissionOverwrites);

  await channel.clearPermissions(role.id);
  assert.equal(now()[role.id], undefined);
  assert.equal(Object.keys(now()).length, 2);
  await assert.rejects(channel.setPermissions(role.id, { allow: ["Speak"], deny: ["Speak"] }), /only be in one of/);
  const thread = await channel.createThread({ name: "x" });
  await assert.rejects(thread.setPermissions(role.id, { allow: ["Speak"] }), /Threads use those/);
});

test("Discord's rules for channel permissions count in tests", async (t) => {
  const { client, bot } = await start(t, {}, { botPermissions: ["ViewChannel", "SendMessages", "ManageRoles"] });
  const channel = client.channels.get(bot.channel.id);
  await channel.setPermissions(bot.tester.id, { allow: ["SendMessages"] });
  await assert.rejects(channel.setPermissions(bot.tester.id, { allow: ["BanMembers"] }), { code: 50013 });
  const { client: weak, bot: none } = await start(t, {}, { botPermissions: ["ViewChannel"] });
  await assert.rejects(weak.channels.get(none.channel.id).clearPermissions("1"), { code: 50013 });
});

test("the link of a message, and what it replies to", async (t) => {
  const { client, bot } = await start(t, { intents: ["guilds", "guildMessages", "directMessages", "messageContent"] });
  let got;
  client.on("messageCreate", (message) => void (got = message));
  const first = await bot.message("first");
  assert.equal(first.url, `https://discord.com/channels/${bot.guildId}/${bot.channel.id}/${first.id}`);
  assert.equal(first.repliedTo, null);
  assert.equal(first.repliedToId, null);
  const answer = await first.reply("answer");
  assert.equal(answer.repliedToId, first.id);
  assert.equal(answer.repliedTo.content, "first");
  assert.equal(answer.repliedTo, answer.repliedTo);
  assert.equal(answer.repliedTo.url, first.url);
  const direct = await bot.message("hi", { direct: true });
  assert.match(direct.url, /channels\/@me\/\d+\/\d+$/);

  const base = { ...got.raw, type: 19, message_reference: { message_id: "5" } };
  await bot.event("MESSAGE_CREATE", { ...base, id: "6", referenced_message: null });
  assert.equal(got.repliedTo, null);
  assert.equal(got.repliedToId, "5");
  // A forwarded message also refers to another one, but does not reply to it.
  await bot.event("MESSAGE_CREATE", { ...base, id: "7", type: 0 });
  assert.equal(got.repliedToId, null);
});

test("guild.me needs no intent and no cache option, and stays up to date", async (t) => {
  const { client, bot, guild } = await start(t);
  assert.equal(guild.me.id, client.user.id);
  assert.equal(guild.members.size, 0);
  assert.ok(guild.me.can("Administrator"));
  assert.ok(guild.me.outranks(bot.tester));
  await bot.event("GUILD_MEMBER_UPDATE", { guild_id: guild.id, user: client.user.raw ?? guild.me.raw.user, roles: guild.me.roleIds, nick: "New" });
  assert.equal(guild.me.nickname, "New");
  assert.ok(guild.me.joinedAt);
  await bot.event("GUILD_DELETE", { id: guild.id });
  assert.equal(guild.me, null);
  const { guild: nothing } = await start(t, { cache: false });
  assert.equal(nothing, undefined);
});

test("one person's ban", async (t) => {
  const { bot, guild } = await start(t);
  const { id } = bot.addMember({ name: "bad" });
  assert.equal(await guild.fetchBan(id), null);
  await guild.ban(id, { reason: "Spam" });
  const ban = await guild.fetchBan(id);
  assert.equal(ban.user.id, id);
  assert.equal(ban.reason, "Spam");
  bot.refuse("GET", "/guilds/*/bans/*");
  await assert.rejects(guild.fetchBan(id), { code: 50013 });
});

test("a link for adding the bot, with what its commands need", async (t) => {
  const { client } = await start(t);
  client.command({ name: "ban", description: "d", botPermissions: ["BanMembers"], run() {} });
  const link = new URL(await client.fetchInviteLink());
  assert.equal(link.origin + link.pathname, "https://discord.com/oauth2/authorize");
  assert.equal(link.searchParams.get("scope"), "bot applications.commands");
  assert.equal(BigInt(link.searchParams.get("permissions")) & P.BanMembers, P.BanMembers);
  assert.ok(link.searchParams.get("client_id"));
  const own = new URL(await client.fetchInviteLink({ permissions: ["KickMembers"], guildId: "5" }));
  assert.equal(own.searchParams.get("permissions"), String(P.KickMembers));
  assert.equal(own.searchParams.get("guild_id"), "5");
});

test("status and start time of voice channels", async (t) => {
  const { client, bot, guild } = await start(t);
  const voice = bot.addChannel({ name: "voice", type: "voice" });
  assert.equal((await guild.fetchVoiceInfo()).size, 0);
  await voice.setVoiceStatus("Chess");
  assert.deepEqual((await guild.fetchVoiceInfo()).get(voice.id), { status: "Chess", startedAt: null });
  client.command({ name: "now", description: "d", run: async (interaction) => interaction.reply((await guild.fetchVoiceInfo()).get(voice.id).status) });
  assert.equal((await bot.command("now")).content, "Chess");
});
