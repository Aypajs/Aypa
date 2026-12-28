// Uses the roles, giveaways and logs of a bot. starters.mjs copies this into it.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { after, test } from "node:test";
import { testBot } from "aypa/testing";

const ending = existsSync("src/bot.ts") ? "ts" : "js";
const { default: client } = await import(`../src/client/client.${ending}`);
const { entries, finish, forgetOld, giveaways } = await import(`../src/utils/giveaways.${ending}`);
await client.load(new URL("../src/commands", import.meta.url), new URL("../src/events", import.meta.url));
const bot = await testBot(client);
after(() => bot.close());
const last = () => bot.messages.at(-1);

test("roles with buttons and with a menu", async () => {
  const roles = ["Red", "Blue", "Green", "Pink", "Gold", "Gray"].map((name) => bot.addRole({ name }));
  const anna = bot.addMember({ name: "anna" });
  const start = async (style, picked, by = bot.owner) => bot.submit(await bot.command("roles", { by, options: { style } }), { roles: picked }, { by });
  const has = () => [...client.guilds.values()][0].fetchMember(anna.id).then(({ roleIds }) => roleIds.map((id) => roles.find((role) => role.id === id)?.name).sort());

  const panel = (await start("buttons", roles)).message;
  assert.match((await bot.click("Red", { by: anna, on: panel })).content, /You now have/);
  assert.deepEqual(await has(), ["Red"]);
  assert.match((await bot.click("Red", { by: anna, on: panel })).content, /no longer have/);
  assert.deepEqual(await has(), []);
  await bot.click("Gray", { by: anna, on: panel });

  const menu = (await start("menu", roles)).message;
  const own = await bot.click("Choose roles", { by: anna, on: menu });
  assert.ok(own.ephemeral);
  assert.deepEqual(own.menus[0].options.length, 6);
  await bot.select(own.menus[0].id, [roles[0].id, roles[1].id], { by: anna, on: own });
  assert.deepEqual(await has(), ["Blue", "Red"]);

  // Nobody gives out roles as high as their own, or those of bots.
  const team = bot.addRole({ name: "Team", permissions: ["ManageRoles"] });
  const helper = bot.addMember({ name: "helper", roles: [team] });
  const above = bot.addRole({ name: "Above" });
  assert.match((await start("buttons", [team], helper)).content, /has to be above Team/);
  assert.match((await start("buttons", [above], helper)).content, /has to be above Above/);
  assert.match((await start("buttons", [bot.addRole({ name: "Bot", managed: true })])).content, /cannot be given/);
  assert.match((await start("buttons", [bot.addRole({ name: "Top", position: 2000 })])).content, /Move my role above Top/);
});

test("giveaways", async () => {
  const people = ["one", "two", "three"].map((name) => bot.addMember({ name }));
  const mentions = (text) => [...text.matchAll(/<@(\d+)>/g)].map(([, id]) => id);
  const start = async (options) => {
    await bot.command("giveaway start", { by: bot.owner, options: { in: 1, unit: "hours", ...options } });
    return bot.messages.findLast(({ content }) => content.includes(options.prize));
  };
  const panel = await start({ prize: "Cake", winners: 2 });
  for (const by of people) assert.match((await bot.click(panel.buttons[0].id, { by, on: panel })).followUps[0].content, /You take part/);
  assert.equal(entries.list().length, 3);
  // Twice to leave.
  await bot.click(panel.buttons[0].id, { by: people[2], on: panel });
  assert.equal(entries.list().length, 2);
  // Runs everything that waits, as if the time had come.
  await bot.task("giveaway");
  assert.deepEqual(mentions(last().content).sort(), [people[0].id, people[1].id].sort());
  const [{ ids: [, id], value }] = giveaways.list();
  assert.ok(value.done && value.drawn);
  // A second time changes nothing.
  const count = bot.messages.length;
  await bot.task("giveaway");
  assert.equal(bot.messages.length, count);
  assert.match((await bot.command("giveaway redraw", { by: bot.owner, options: { giveaway: id } })).content, /has won already/);
  entries.set([id, people[2].id], { joined: true });
  await bot.command("giveaway redraw", { by: bot.owner, options: { giveaway: id } });
  assert.deepEqual(mentions(last().content), [people[2].id]);

  await start({ prize: "Tea" });
  const choices = await bot.autocomplete("giveaway end", "giveaway", "te", { by: bot.owner });
  assert.deepEqual(choices.map(({ name }) => name), ["Tea"]);
  await bot.command("giveaway end", { by: bot.owner, options: { giveaway: choices[0].value } });
  assert.match(last().content, /Nobody took part in the giveaway of \*\*Tea\*\*/);
  assert.match((await bot.command("giveaway end", { by: bot.owner, options: { giveaway: "nothing" } })).content, /Pick one/);
  // People can type something instead of picking it.
  for (const name of ["giveaway end", "giveaway redraw"]) assert.match((await bot.command(name, { by: bot.owner, options: { giveaway: "Tea: 1 month" } })).content, /Pick one/);

  await start({ prize: "Pie" });
  const [{ value: pie }] = await bot.autocomplete("giveaway end", "giveaway", "pie", { by: bot.owner });
  await Promise.all([1, 2].map(() => finish(client, bot.guildId, pie)));
  assert.equal(bot.messages.filter(({ content }) => content.includes("took part in the giveaway of **Pie**")).length, 1);

  for (const { ids } of giveaways.list()) giveaways.set(ids, { endsAt: 1 });
  forgetOld();
  assert.deepEqual([giveaways.list(), entries.list()], [[], []]);
});

test("logs", async () => {
  const anna = bot.addMember({ name: "anna" });
  const channel = bot.addChannel({ name: "log" });
  const sent = () => bot.messages.filter(({ channelId }) => channelId === channel.id);
  // Without the first one, which says that the logs are on.
  const logged = () => sent().slice(1).flatMap(({ embeds }) => embeds);
  const before = await bot.message("nobody sees this", { by: anna });
  await bot.event("MESSAGE_DELETE", { id: before.id, channel_id: bot.channel.id, guild_id: bot.guildId });
  assert.deepEqual(logged(), []);

  await bot.command("logs", { by: bot.owner, options: { channel } });
  const message = await bot.message("first", { by: anna });
  await bot.event("MESSAGE_UPDATE", { ...message.raw, guild_id: bot.guildId, content: "second" });
  await bot.event("MESSAGE_UPDATE", { ...message.raw, guild_id: bot.guildId, content: "second", embeds: [{ title: "Link" }] });
  await bot.event("MESSAGE_DELETE", { id: message.id, channel_id: bot.channel.id, guild_id: bot.guildId });
  await bot.event("MESSAGE_DELETE", { id: "1", channel_id: bot.channel.id, guild_id: bot.guildId });
  const joe = await bot.join({ name: "joe" });
  await bot.leave(joe);
  for (const name of ["GUILD_BAN_ADD", "GUILD_BAN_REMOVE"]) await bot.event(name, { guild_id: bot.guildId, user: joe.user.raw });
  assert.deepEqual(logged().map(({ title }) => title), ["Message edited", "Message deleted", "Message deleted", "Joined", "Left or was kicked", "Banned", "Ban lifted"]);
  assert.match(logged()[0].description, /first[^]*second/);
  assert.equal(logged()[1].description, "second");
  assert.match(logged()[2].description, /too old/);
  // Many at once share a few messages.
  const before100 = sent().length;
  await bot.event("MESSAGE_DELETE_BULK", { ids: Array.from({ length: 100 }, (_, i) => String(i + 1)), channel_id: bot.channel.id, guild_id: bot.guildId });
  assert.equal(logged().length, 107);
  assert.ok(sent().length - before100 <= 12, `${sent().length - before100} messages`);
  await bot.command("logs", { by: bot.owner });
  await bot.join({ name: "eve" });
  assert.equal(logged().length, 107);
});
