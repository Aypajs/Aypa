// People who ask to join, searching threads, single dates of repeating events, and who may use commands.
import test from "node:test";
import assert from "node:assert/strict";
import { testBot } from "../dist/testing/index.js";
import { Client, JoinRequest, ScheduledEvent } from "../dist/index.js";
import { internal } from "./internal.js";

const { datesOf, isOnRule, repeatRule } = await internal("structures/repeat");

const start = () => testBot(new Client(undefined, { intents: ["guilds"] }));
const user = { id: "5", username: "anna", global_name: null, avatar: null, discriminator: "0" };
const DAY = 86_400_000;

test("join requests", async (t) => {
  const bot = await start();
  t.after(() => bot.close());
  const raw = {
    id: "31",
    created_at: "2026-12-01T10:00:00+00:00",
    reviewed_at: null,
    application_status: "SUBMITTED",
    rejection_reason: null,
    guild_id: bot.guildId,
    user_id: "5",
    user,
    form_responses: [
      { field_type: "TERMS", label: "Rules", values: ["Be nice"], response: true },
      { field_type: "TEXT_INPUT", label: "Why?", response: "Fun" },
      { field_type: "MULTIPLE_CHOICE", label: "Age", choices: ["Young", "Old"], response: 1 },
      { field_type: "PARAGRAPH" },
    ],
  };
  bot.answer("GET", "/guilds/*/requests", { total: 7, guild_join_requests: [raw] });
  bot.answer("PATCH", "/guilds/*/requests/*", ({ body }) => ({ ...raw, application_status: body.action, rejection_reason: body.rejection_reason ?? null, reviewed_at: "2026-12-02T10:00:00+00:00" }));
  const guild = bot.client.guilds.get(bot.guildId);

  const { requests: [request], total } = await guild.fetchJoinRequests({ limit: 1 });
  assert.equal(total, 7);
  assert.deepEqual(bot.requests.at(-1).query, { status: "SUBMITTED", limit: 1, before: undefined, after: undefined });
  assert.ok(request instanceof JoinRequest);
  assert.deepEqual([request.status, request.user.username, request.userId, request.reviewedAt], ["waiting", "anna", "5", null]);
  assert.deepEqual(request.answers, [
    { question: "Rules", answer: "Yes" },
    { question: "Why?", answer: "Fun" },
    { question: "Age", answer: "Old" },
    { question: "", answer: "" },
  ]);
  assert.equal((await request.approve()).status, "approved");
  const rejected = await request.reject("Too young");
  assert.deepEqual([rejected.status, rejected.rejectionReason, rejected.reviewedAt.getUTCDate()], ["rejected", "Too young", 2]);
  assert.deepEqual(bot.requests.at(-1).body, { action: "REJECTED", rejection_reason: "Too young" });
  await assert.rejects(request.reject("x".repeat(161)), /up to 160/);
  await assert.rejects(guild.fetchJoinRequests({ status: "open" }), /one of waiting, rejected, approved/);
  // A server without any.
  bot.answer("GET", "/guilds/*/requests", {});
  assert.deepEqual(await guild.fetchJoinRequests(), { requests: [], total: 0 });
});

test("search threads", async (t) => {
  const bot = await start();
  t.after(() => bot.close());
  let asked = 0;
  const thread = { id: "41", type: 11, name: "Help me", guild_id: bot.guildId, parent_id: bot.channel.id };
  // Discord prepares the search first.
  bot.answer("GET", "/channels/*/threads/search", () => (asked++ ? { threads: [thread], members: [], has_more: false, total_results: 3 } : { retry_after: 0.01 }));
  const { threads, total } = await bot.channel.searchThreads({ name: "help", tagIds: ["1", "2"], allTags: true, archived: false, sort: "oldest" });
  assert.deepEqual([threads[0].name, threads[0].isThread, total, asked], ["Help me", true, 3, 2]);
  const { query } = bot.requests.at(-1);
  assert.deepEqual([query.name, query.tag, query.tag_setting, query.archived, query.sort_by, query.sort_order], ["help", ["1", "2"], "match_all", false, "creation_time", "asc"]);
  await bot.channel.searchThreads();
  assert.deepEqual([bot.requests.at(-1).query.tag_setting, bot.requests.at(-1).query.sort_by], [undefined, "last_message_time"]);
});

test("the dates of repeating events", () => {
  const dates = (repeats, first, count, from = first) => datesOf(repeatRule(repeats, new Date(first)), Date.parse(from), count).map((date) => date.toISOString().slice(0, 10));
  assert.deepEqual(dates("daily", "2027-01-30T20:00:00Z", 3), ["2027-01-30", "2027-01-31", "2027-02-01"]);
  // The time of the day counts too.
  assert.deepEqual(dates("daily", "2027-01-30T20:00:00Z", 1, "2027-02-05T20:00:01Z"), ["2027-02-06"]);
  assert.deepEqual(dates("weekdays", "2027-01-01T20:00:00Z", 3), ["2027-01-01", "2027-01-04", "2027-01-05"]);
  assert.deepEqual(dates("weekends", "2027-01-02T20:00:00Z", 3), ["2027-01-02", "2027-01-03", "2027-01-09"]);
  assert.deepEqual(dates("weekly", "2027-01-01T20:00:00Z", 2, "2027-01-02T00:00:00Z"), ["2027-01-08", "2027-01-15"]);
  assert.deepEqual(dates("everyTwoWeeks", "2027-01-01T20:00:00Z", 2, "2027-01-02T00:00:00Z"), ["2027-01-15", "2027-01-29"]);
  // The second Friday of a month.
  assert.deepEqual(dates("monthly", "2027-01-08T20:00:00Z", 3), ["2027-01-08", "2027-02-12", "2027-03-12"]);
  assert.deepEqual(dates("yearly", "2096-02-29T20:00:00Z", 2), ["2096-02-29", "2104-02-29"]);
  assert.deepEqual(dates("daily", "2027-01-30T20:00:00Z", 0), []);
  const rule = repeatRule("daily", new Date("2027-01-30T20:00:00Z"));
  assert.deepEqual(datesOf({ ...rule, end: "2027-01-31T21:00:00Z" }, 0, 5).length, 2);
  assert.equal(isOnRule(rule, new Date("2027-01-31T19:00:00Z")), false);
  assert.equal(isOnRule(rule, new Date("2027-01-29T20:00:00Z")), false);
  assert.equal(isOnRule(rule, new Date(NaN)), false);
});

test("move and cancel one date of an event", async (t) => {
  const bot = await start();
  t.after(() => bot.close());
  // Discord leaves out the fractions of a second, and would take the date after this one for a time that has them.
  const first = new Date(Math.floor(Date.now() / 1000) * 1000 + DAY);
  const startsAt = new Date(first.getTime() + 784);
  const raw = { id: "31", guild_id: bot.guildId, scheduled_start_time: startsAt.toISOString(), recurrence_rule: repeatRule("weekly", startsAt) };
  const event = new ScheduledEvent(bot.client, raw);
  bot.answer("POST", "/guilds/*/scheduled-events/*/exceptions", ({ body }) => ({
    event_id: "31",
    event_exception_id: "77",
    scheduled_start_time: body.scheduled_start_time ?? null,
    scheduled_end_time: null,
    is_canceled: body.is_canceled ?? false,
  }));
  bot.answer("DELETE", "/guilds/*/scheduled-events/*/exceptions/*", undefined);
  bot.answer("GET", "/guilds/*/scheduled-events/*/users/counts", { guild_scheduled_event_count: 12, guild_scheduled_event_exception_counts: {} });

  bot.answer("POST", "/guilds/*/scheduled-events", ({ body }) => ({ ...raw, ...body }));
  await bot.client.guilds.get(bot.guildId).createScheduledEvent({ name: "Quiz", startsAt, endsAt: new Date(startsAt.getTime() + 60_000), location: "Here", repeats: "daily" });
  const created = bot.requests.at(-1).body;
  assert.deepEqual([created.scheduled_start_time, created.recurrence_rule.start], [first.toISOString(), first.toISOString()]);

  const [, second] = event.nextDates();
  assert.equal(second.getTime(), first.getTime() + 7 * DAY);
  const later = new Date(second.getTime() + 3_600_000);
  const moved = await event.changeDate(second, { startsAt: later });
  assert.deepEqual([moved.startsAt.getTime(), moved.endsAt, moved.canceled], [later.getTime(), null, false]);
  assert.deepEqual(bot.requests.at(-1).body, { original_scheduled_start_time: second.toISOString(), scheduled_start_time: later.toISOString() });
  const canceled = await event.cancelDate(new Date(startsAt.getTime() + 7 * DAY));
  assert.deepEqual(bot.requests.at(-1).body, { original_scheduled_start_time: second.toISOString(), is_canceled: true });
  assert.ok(canceled.canceled);
  await canceled.undo();
  assert.equal(bot.requests.at(-1).path, `/guilds/${bot.guildId}/scheduled-events/31/exceptions/77`);
  assert.equal(await event.fetchUserCount(), 12);
  assert.deepEqual(new ScheduledEvent(bot.client, { ...raw, guild_scheduled_event_exceptions: [canceled.raw] }).changedDates.map(({ id }) => id), ["77"]);
  assert.deepEqual(event.changedDates, []);

  await assert.rejects(event.cancelDate(later), /does not take place at .* Use one of event\.nextDates\(\)/);
  await assert.rejects(event.cancelDate(new Date("x")), /an invalid date/);
  await assert.rejects(event.changeDate(second, {}), /use cancelDate/);
  const once = new ScheduledEvent(bot.client, { ...raw, recurrence_rule: null });
  assert.deepEqual(once.nextDates().map(Number), [startsAt.getTime()]);
  await assert.rejects(once.cancelDate(first), /does not repeat/);
});

test("who may use the commands", async (t) => {
  const bot = await start();
  t.after(() => bot.close());
  bot.answer("GET", "/applications/*/guilds/*/commands/permissions", [
    { id: "8", application_id: "77", guild_id: bot.guildId, permissions: [{ id: "3", type: 1, permission: false }] },
    { id: "77", application_id: "77", guild_id: bot.guildId, permissions: [{ id: "4", type: 3, permission: true }] },
  ]);
  assert.deepEqual(await bot.client.fetchCommandPermissions(bot.guildId), [
    { guildId: bot.guildId, commandId: "8", permissions: [{ id: "3", type: "role", allowed: false }] },
    { guildId: bot.guildId, commandId: null, permissions: [{ id: "4", type: "channel", allowed: true }] },
  ]);
});
