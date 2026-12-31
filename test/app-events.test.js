// What Discord sends to a web address about the app, repeating events, and other parts of Discord's API.
import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { testBot } from "../dist/testing/index.js";
import { Client, Guild, ScheduledEvent } from "../dist/index.js";
import { internal } from "./internal.js";

const { repeatRule } = await internal("structures/repeat");

const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const KEY = Buffer.from(publicKey.export({ format: "jwk" }).x, "base64url").toString("hex");
const user = { id: "5", username: "anna", global_name: null, avatar: null, discriminator: "0" };

const web = () => {
  const client = new Client("t", { publicKey: KEY });
  const send = (body, options) => {
    const text = JSON.stringify({ version: 1, application_id: "77", ...body });
    const signature = sign(null, Buffer.from(`1${text}`), privateKey).toString("hex");
    const headers = { "x-signature-timestamp": "1", "x-signature-ed25519": signature };
    return client.handleRequest(new Request("http://x/", { method: "POST", headers, body: text }), options);
  };
  const event = (type, data, options) => send({ type: 1, event: { type, timestamp: "2024-10-18T14:42:53.064834", data } }, options);
  return { client, send, event };
};

test("app events: the test of the address, and events that Aypa does not know", async () => {
  const { client, send, event } = web();
  client.on("error", assert.fail);
  for (const response of [await send({ type: 0 }), await event("SOMETHING_NEW", {})]) {
    assert.equal(response.status, 204);
    assert.equal(await response.text(), "");
  }
  // Interactions still have a test of their own.
  assert.deepEqual(await (await send({ type: 1 })).json(), { type: 1 });
  const unsigned = new Request("http://x/", { method: "POST", body: '{"type":0}' });
  assert.equal((await client.handleRequest(unsigned)).status, 401);
});

test("app events: added, removed and bought", async () => {
  const { client, event } = web();
  const seen = [];
  client.on("appAdd", (install) => seen.push(install));
  client.on("appRemove", (who) => seen.push(who));
  for (const name of ["purchaseCreate", "purchaseUpdate", "purchaseDelete"]) client.on(name, (purchase) => seen.push([name, purchase.id]));
  const guild = { id: "9", name: "Home", owner_id: "5", roles: [], emojis: [], stickers: [], features: [] };
  const waiting = client.waitFor("appAdd", { filter: ({ guild }) => guild !== null });
  await event("APPLICATION_AUTHORIZED", { integration_type: 1, user, scopes: ["applications.commands"] });
  await event("APPLICATION_AUTHORIZED", { integration_type: 0, user, scopes: ["bot"], guild });
  assert.equal(seen[0].user.id, "5");
  assert.equal(seen[0].guild, null);
  assert.ok(seen[1].guild instanceof Guild);
  assert.equal(seen[1].guild.name, "Home");
  assert.deepEqual(seen[1].scopes, ["bot"]);
  assert.equal((await waiting).guild.id, "9");
  assert.equal(client.guilds.size, 0);
  await event("APPLICATION_DEAUTHORIZED", { user });
  assert.equal(seen[2].username, "anna");
  for (const type of ["CREATE", "UPDATE", "DELETE"]) await event(`ENTITLEMENT_${type}`, { id: "3", sku_id: "4", application_id: "77", type: 8, deleted: false });
  assert.deepEqual(seen.slice(3), [["purchaseCreate", "3"], ["purchaseUpdate", "3"], ["purchaseDelete", "3"]]);
});

test("app events: the answer does not wait for listeners, but the host can", async () => {
  const { client, event } = web();
  const errors = [];
  client.on("error", (error) => errors.push(error.message));
  let finish, done = false, once = 0;
  client.on("appRemove", async () => {
    await new Promise((resolve) => (finish = resolve));
    done = true;
  });
  client.once("appRemove", () => void once++);
  client.on("appRemove", async () => { throw new Error("oops"); });
  const work = [];
  assert.equal((await event("APPLICATION_DEAUTHORIZED", { user }, { waitUntil: (promise) => work.push(promise) })).status, 204);
  assert.equal(done, false);
  finish();
  await Promise.all(work);
  assert.equal(done, true);
  assert.deepEqual(errors, ["oops"]);
  await event("APPLICATION_DEAUTHORIZED", { user });
  assert.equal(once, 1);
});

test("repeating events: the rule comes from the first date", () => {
  const rule = (repeats, date) => {
    const { start, ...rest } = repeatRule(repeats, new Date(date));
    assert.equal(start, new Date(date).toISOString());
    return rest;
  };
  // 9 January 2026 is the second Friday. In Berlin, 23:30 UTC is already Saturday.
  const friday = "2026-01-09T23:30:00Z";
  assert.deepEqual(rule("daily", friday), { frequency: 3, interval: 1 });
  assert.deepEqual(rule("weekdays", friday), { frequency: 3, interval: 1, by_weekday: [0, 1, 2, 3, 4] });
  assert.deepEqual(rule("weekends", "2026-01-11T10:00:00Z"), { frequency: 3, interval: 1, by_weekday: [5, 6] });
  assert.deepEqual(rule("weekly", friday), { frequency: 2, interval: 1, by_weekday: [4] });
  assert.deepEqual(rule("weekly", "2026-01-11T10:00:00Z"), { frequency: 2, interval: 1, by_weekday: [6] });
  assert.deepEqual(rule("everyTwoWeeks", friday), { frequency: 2, interval: 2, by_weekday: [4] });
  assert.deepEqual(rule("monthly", friday), { frequency: 1, interval: 1, by_n_weekday: [{ n: 2, day: 4 }] });
  assert.deepEqual(rule("monthly", "2026-01-31T10:00:00Z").by_n_weekday, [{ n: 5, day: 5 }]);
  assert.deepEqual(rule("yearly", friday), { frequency: 0, interval: 1, by_month: [1], by_month_day: [9] });
  assert.throws(() => rule("weekends", friday), /start on one.*UTC/);
  assert.throws(() => rule("hourly", friday), /cannot repeat "hourly"/);
});

test("repeating events: made, moved, changed and stopped", async (t) => {
  const bot = await testBot(new Client(undefined, { intents: ["guilds"] }));
  t.after(() => bot.close());
  const guild = bot.client.guilds.get(bot.guildId);
  const path = "/guilds/*/scheduled-events";
  let current = {};
  bot.answer("POST", path, ({ body }) => (current = { id: "31", guild_id: bot.guildId, status: 1, ...body }));
  bot.answer("PATCH", `${path}/*`, ({ body }) => (current = { ...current, ...body }));
  const last = () => bot.requests.at(-1).body;
  const startsAt = new Date("2026-01-09T18:00:00Z");
  const place = { location: "Park", endsAt: new Date("2026-01-09T20:00:00Z") };
  let event = await guild.createScheduledEvent({ name: "Quiz", startsAt, repeats: "weekly", ...place });
  assert.ok(event instanceof ScheduledEvent);
  assert.equal(event.repeats, "weekly");
  await event.edit({ name: "Big quiz" });
  assert.deepEqual(last(), { name: "Big quiz" });
  event = await event.edit({ startsAt: new Date("2026-01-10T18:00:00Z") });
  assert.deepEqual(last().recurrence_rule.by_weekday, [5]);
  event = await event.edit({ repeats: "monthly" });
  assert.deepEqual(last(), { recurrence_rule: { start: "2026-01-10T18:00:00.000Z", frequency: 1, interval: 1, by_n_weekday: [{ n: 2, day: 5 }] } });
  assert.equal(event.repeats, "monthly");
  event = await event.edit({ startsAt, repeats: null });
  assert.equal(last().recurrence_rule, null);
  assert.equal(event.repeats, null);
  await event.edit({ startsAt });
  assert.equal("recurrence_rule" in last(), false);
  // Pairs of days that only Discord's own window offers stay the same when the event moves.
  for (const days of [[4, 5], [1, 2, 3, 4, 5]]) {
    const own = new ScheduledEvent(bot.client, { id: "31", guild_id: bot.guildId, recurrence_rule: { frequency: 3, interval: 1, by_weekday: days, start: "x", end: null, count: null } });
    await own.edit({ startsAt });
    assert.deepEqual(last().recurrence_rule, { start: startsAt.toISOString(), frequency: 3, interval: 1, by_weekday: days });
  }
  for (const [frequency, by_weekday, name] of [[3, null, "daily"], [3, [6, 0], "weekends"], [3, [1, 2, 3, 4, 5], "weekdays"], [0, null, "yearly"]]) {
    assert.equal(new ScheduledEvent(bot.client, { recurrence_rule: { frequency, interval: 1, by_weekday } }).repeats, name);
  }
});

test("connected apps, the server's own link, sticker packs and Activities", async (t) => {
  const client = new Client(undefined, { intents: ["guilds"] });
  client.command({ name: "play", description: "d", run: (interaction) => interaction.launchActivity() });
  const bot = await testBot(client);
  t.after(() => bot.close());
  const guild = client.guilds.get(bot.guildId);
  bot.answer("GET", "/guilds/*/integrations", () => [{ id: "3", name: "Music", type: "discord", enabled: true, account: {}, application: { id: "88" } }]);
  bot.answer("DELETE", "/guilds/*/integrations/*", () => undefined);
  const [app] = await guild.fetchIntegrations();
  assert.deepEqual([app.id, app.guildId, app.applicationId], ["3", bot.guildId, "88"]);
  await guild.removeIntegration(app.id, "Not used");
  assert.equal(bot.requests.at(-1).reason, "Not used");

  bot.answer("GET", "/guilds/*/vanity-url", () => ({ code: "aypa", uses: 12 }));
  assert.deepEqual(await guild.fetchVanityInvite(), { code: "aypa", url: "https://discord.gg/aypa", uses: 12 });
  bot.answer("GET", "/guilds/*/vanity-url", () => ({ code: null, uses: 0 }));
  assert.equal(await guild.fetchVanityInvite(), null);

  const raw = { id: "1", name: "Wumpus", description: "d", sku_id: "2", stickers: [{ id: "7", name: "Wave", description: "", tags: "wave", type: 1, format_type: 3 }] };
  bot.answer("GET", "/sticker-packs", () => ({ sticker_packs: [raw] }));
  const [pack] = await client.fetchStickerPacks();
  assert.deepEqual(pack.stickers, [{ id: "7", name: "Wave", description: null, url: "https://cdn.discordapp.com/stickers/7.json" }]);

  await bot.command("play");
  assert.deepEqual(bot.requestsTo("POST", "/interactions/*").at(-1)?.body ?? bot.requests.at(-1).body, { type: 12 });
});
