import test, { after } from "node:test";
import assert from "node:assert/strict";
import { testBot } from "../dist/testing/index.js";
import { button, Client, row, select, text } from "../dist/index.js";

const start = async (options) => testBot(new Client(undefined, { intents: ["guilds", "guildMessages"] }), options);
const bot = await start();
const guest = await start({ botPermissions: ["SendMessages", "ManageRoles", "KickMembers"] });
after(() => {
  bot.close();
  guest.close();
});
const guildOf = (b) => b.client.guilds.get(b.guildId);
const refused = (promise, pattern, code = 50035) =>
  assert.rejects(promise, (error) => {
    assert.equal(error.code, code, error.message);
    assert.match(error.message, pattern);
    return true;
  });

test("messages that are too long or have wrong parts", async () => {
  const send = (message) => bot.channel.send(message);
  await refused(send("a".repeat(2001)), /content: Must be 2000 or fewer/);
  await refused(send({ embeds: [{ title: "a".repeat(257) }] }), /embeds\[0\]\.title: Must be 256/);
  await refused(send({ embeds: [{ fields: [{ name: "a", value: "b" }, { name: "a", value: "" }] }] }), /embeds\[0\]\.fields\[1\]\.value: This field is required/);
  await refused(send({ embeds: [{ description: "a".repeat(4000) }, { description: "a".repeat(2001) }] }), /6000/);
  const press = (id, label = "a") => button({ id, label });
  await refused(send({ content: "a", components: [row(press("same")), row(press("same"))] }), /duplicated: "same"/);
  await refused(send({ content: "a", components: [row(press("a", "b".repeat(81)))] }), /label: Must be 80/);
  await refused(send({ content: "a", components: Array.from({ length: 6 }, (_, i) => row(press(`${i}`))) }), /components: Must be 5/);
  await refused(send({ content: "a", components: [row(select({ id: "m", options: [] }))] }), /options: This field is required/);
  await refused(send({ layout: [text("a".repeat(2001)), text("a".repeat(2000))] }), /4000/);
  await refused(send({ layout: Array.from({ length: 41 }, () => text("a")) }), /exceed 40/);
  await refused(send({ poll: { question: "a", answers: ["b".repeat(56)] } }), /55/);
  await refused(send(" "), /empty message/, 50006);
  // What just fits is fine.
  const sent = await send({ content: "a".repeat(2000), embeds: [{ description: "b".repeat(4096) }], components: Array.from({ length: 5 }, (_, i) => row(press(`${i}`))) });
  await refused(sent.edit("a".repeat(2001)), /2000/);
  const fromOther = await bot.message("hi", { by: bot.tester });
  await refused(bot.client.editMessage(bot.channel.id, fromOther.id, "a"), /another user/, 50005);
  await sent.delete();
  await refused(sent.reply("a"), /message_reference: Unknown message/);
});

test("commands that Discord would not take", async () => {
  const { client } = bot;
  const add = (options) => client.command({ description: "a", run: (i) => i.reply("a"), ...options });
  add({ name: "Upper" });
  add({ name: "long", description: "a".repeat(101) });
  add({ name: "good", options: { some_text: { type: "string", description: "a" } } });
  await assert.rejects(bot.command("Upper"), /would not take the command "Upper": .*small letters/);
  await assert.rejects(bot.command("long"), /description: Must be 100/);
  assert.equal((await bot.command("good")).content, "a");
  client.command({ name: "form", description: "a", run: (i) => i.showForm({ id: "f", title: "a".repeat(46), fields: { a: { label: "a" } } }) });
  await assert.rejects(bot.command("form"), /data\.title: Must be 45/);
});

test("what the bot may not do", async () => {
  const { channel, tester } = guest;
  const sent = await channel.send("a");
  await sent.delete();
  const theirs = await guest.message("hi", { by: tester });
  await refused(theirs.delete(), /ManageMessages/, 50013);
  await refused(tester.ban(), /BanMembers/, 50013);
  await refused(channel.send({ files: [{ name: "a", data: "a" }] }), /AttachFiles/, 50013);
  await refused(guildOf(guest).createChannel({ name: "a" }), /ManageChannels/, 50013);
  await refused(guildOf(guest).createRole({ name: "a", permissions: ["BanMembers"] }), /cannot give permissions/, 50013);

  const low = guest.addRole({ name: "low" });
  const high = guest.addRole({ name: "high", position: 2000 });
  await tester.addRole(low.id);
  assert.deepEqual(guest.member(tester.id).roleIds, [low.id]);
  await refused(tester.addRole(high.id), /"high" is not below/, 50013);
  const boss = guest.addMember({ name: "boss", roles: [high] });
  await refused(boss.kick(), /highest role of this member/, 50013);
  await refused(guest.owner.kick(), /owner/, 50013);
  await tester.kick();
  assert.ok(!guest.hasMember(tester.id));

  const secret = await guildOf(bot).createChannel({ name: "secret", permissionOverwrites: [{ id: bot.guildId, type: "role", deny: ["ViewChannel"] }] });
  await secret.send("administrators see everything");

  await refused(bot.owner.timeout({ minutes: 1 }), /administrators|owner/, 50013);
  const admin = bot.addMember({ permissions: ["Administrator"] });
  await refused(admin.timeout({ minutes: 1 }), /administrators/, 50013);
});

test("a channel that is closed for the bot", async () => {
  const other = await start({ botPermissions: ["ManageChannels", "ManageRoles", "ViewChannel", "SendMessages"] });
  const guild = guildOf(other);
  const closed = await guild.createChannel({ name: "closed", permissionOverwrites: [{ id: other.guildId, type: "role", deny: ["ViewChannel"] }] });
  await refused(closed.send("a"), /Missing Access/, 50001);
  const silent = await guild.createChannel({ name: "silent", permissionOverwrites: [{ id: other.guildId, type: "role", deny: ["SendMessages"] }] });
  await refused(silent.send("a"), /SendMessages/, 50013);
  const mine = { id: other.client.user.id, type: "member", allow: ["SendMessages"] };
  const allowed = await guild.createChannel({ name: "mine", permissionOverwrites: [{ id: other.guildId, type: "role", deny: ["SendMessages"] }, mine] });
  await allowed.send("a");
  // A prepared answer still goes first.
  other.answer("POST", `/channels/${closed.id}/messages`, { id: "1", channel_id: closed.id, author: { id: "1" }, content: "", embeds: [], attachments: [] });
  assert.equal((await closed.send("a")).id, "1");
  other.close();
});

test("events with dates like on Discord", async () => {
  const guild = guildOf(bot);
  // The mistakes that the bot made on the real Discord: a part of a second in the time of a date.
  const startsAt = new Date(Math.floor(Date.now() / 1000) * 1000 + 86_400_000 + 784);
  const options = { name: "Quiz", location: "Here", startsAt, endsAt: new Date(startsAt.getTime() + 3_600_000) };
  const event = await guild.createScheduledEvent({ ...options, repeats: "daily" });
  assert.equal(event.startsAt.getMilliseconds(), 0);
  const [first, second, third] = event.nextDates();

  const later = new Date(second.getTime() + 1_800_000);
  const raw = (body) => bot.client.rest.post(`/guilds/${bot.guildId}/scheduled-events/${event.id}/exceptions`, { body });
  await refused(raw({ original_scheduled_start_time: new Date(first.getTime() + 784).toISOString(), scheduled_start_time: new Date(first.getTime() - 1000).toISOString() }), /previous recurrence/);
  const wrongDay = await raw({ original_scheduled_start_time: new Date(first.getTime() + 784).toISOString(), is_canceled: true });
  assert.equal(new Date(Number((BigInt(wrongDay.event_exception_id) >> 22n) + 1420070400000n)).getTime(), second.getTime());

  const moved = await event.changeDate(second, { startsAt: later });
  assert.deepEqual([moved.date.getTime(), moved.startsAt.getTime(), moved.canceled], [second.getTime(), later.getTime(), false]);
  await event.cancelDate(third);
  const [now] = await guild.fetchScheduledEvents();
  assert.deepEqual(now.changedDates.map(({ canceled }) => canceled), [false, true]);
  await now.changedDates[0].undo();
  assert.equal((await guild.fetchScheduledEvents())[0].changedDates.length, 1);
  await refused(moved.undo(), /Unknown/, 10070);

  await refused(guild.createScheduledEvent({ ...options, startsAt: new Date(0) }), /in the past/);
  await refused(guild.createScheduledEvent({ ...options, endsAt: new Date(startsAt.getTime() - 1000) }), /before its start/);
  await refused(guild.createScheduledEvent({ ...options, name: "a".repeat(101) }), /name: Must be 100/);
  await event.delete();
  assert.deepEqual(await guild.fetchScheduledEvents(), []);
  await refused(guildOf(guest).createScheduledEvent(options), /CreateEvents/, 50013);
});

test("who is interested in one date", async () => {
  const guild = guildOf(bot);
  const startsAt = new Date(Date.now() + 86_400_000);
  const event = await guild.createScheduledEvent({ name: "Quiz", location: "Here", startsAt, endsAt: new Date(startsAt.getTime() + 60_000), repeats: "daily" });
  const [, second] = event.nextDates();
  const id = String((BigInt(second.getTime()) - 1420070400000n) << 22n);
  bot.answer("GET", `/guilds/*/scheduled-events/*/${id}/users`, [{ user: bot.tester.user.raw }]);
  bot.answer("GET", "/guilds/*/scheduled-events/*/users/counts", { guild_scheduled_event_count: 5, guild_scheduled_event_exception_counts: { [id]: 2 } });
  assert.deepEqual((await event.fetchUsers({ date: second, limit: 3 })).map((user) => user.id), [bot.tester.id]);
  assert.deepEqual(bot.requests.at(-1).query, { limit: 3 });
  assert.deepEqual([await event.fetchUserCount(), await event.fetchUserCount(second)], [5, 2]);
  assert.equal(bot.requests.at(-1).query.guild_scheduled_event_exception_ids, id);
  await assert.rejects(event.fetchUsers({ date: new Date(second.getTime() + 5000) }), /does not take place/);
});
