// Things the bot does by itself at certain times.
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { Client, task } from "../dist/index.js";
import { internal } from "./internal.js";

const { nextRun } = await internal("tasks/schedule");
const { Scheduler } = await internal("tasks/scheduler");

const next = (schedule, after) => new Date(nextRun(schedule, Date.parse(after))).toISOString().replace(":00.000Z", "Z");
const berlin = { timeZone: "Europe/Berlin" };

test("every minute, hour, day, week and month", () => {
  const utc = { timeZone: "UTC" };
  assert.equal(next({ every: "minute" }, "2026-01-01T10:00:00Z"), "2026-01-01T10:01Z");
  assert.equal(next({ every: "hour" }, "2026-01-01T10:00:00Z"), "2026-01-01T11:00Z");
  assert.equal(next({ every: "hour", at: ":30" }, "2026-01-01T10:00:00Z"), "2026-01-01T10:30Z");
  // Half an hour off, as in India.
  assert.equal(next({ every: "hour", timeZone: "Asia/Kolkata" }, "2026-01-01T10:00:00Z"), "2026-01-01T10:30Z");
  assert.equal(next({ every: "day", at: "09:00", ...utc }, "2026-01-01T08:59:59Z"), "2026-01-01T09:00Z");
  assert.equal(next({ every: "day", at: "09:00", ...utc }, "2026-01-01T09:00:00Z"), "2026-01-02T09:00Z");
  assert.equal(next({ every: "day", at: "09:00", ...berlin }, "2026-07-01T00:00:00Z"), "2026-07-01T07:00Z");
  assert.equal(next({ every: "week", at: "20:00", ...utc }, "2026-01-01T00:00:00Z"), "2026-01-05T20:00Z");
  assert.equal(next({ every: "week", on: ["friday", "thursday"], ...utc }, "2026-01-01T00:00:00Z"), "2026-01-02T00:00Z");
  assert.equal(next({ every: "month", ...utc }, "2026-01-01T00:00:00Z"), "2026-02-01T00:00Z");
  assert.equal(next({ every: "month", on: 31, ...utc }, "2026-01-31T00:00:00Z"), "2026-02-28T00:00Z");
  assert.equal(next({ every: { minutes: 1, seconds: 30 } }, "2026-01-01T00:00:00Z"), "2026-01-01T00:01:30.000Z");
  // Already tomorrow there.
  assert.equal(next({ every: "day", timeZone: "Pacific/Auckland" }, "2026-06-01T11:59:00Z"), "2026-06-01T12:00Z");
});

test("exactly once a day when clocks change", () => {
  const runs = (schedule, from, days) => {
    const list = [];
    for (let time = Date.parse(from), i = 0; i < days; i++) list.push(new Date((time = nextRun(schedule, time))).toISOString().slice(0, 16));
    return list;
  };
  // 02:30 does not exist on 29 March, and comes twice on 25 October.
  assert.deepEqual(runs({ every: "day", at: "02:30", ...berlin }, "2026-03-28T00:00:00Z", 3), ["2026-03-28T01:30", "2026-03-29T01:30", "2026-03-30T00:30"]);
  assert.deepEqual(runs({ every: "day", at: "02:30", ...berlin }, "2026-10-24T00:00:00Z", 3), ["2026-10-24T00:30", "2026-10-25T00:30", "2026-10-26T01:30"]);
  // In Havana, midnight itself is skipped and comes twice.
  const havana = { every: "day", timeZone: "America/Havana" };
  assert.deepEqual(runs(havana, "2026-03-07T12:00:00Z", 2), ["2026-03-08T05:00", "2026-03-09T04:00"]);
  assert.deepEqual(runs(havana, "2026-10-31T12:00:00Z", 2), ["2026-11-01T04:00", "2026-11-02T05:00"]);
  for (const timeZone of ["Europe/Berlin", "America/New_York", "Australia/Lord_Howe", "America/Havana"]) {
    for (const at of ["00:00", "01:45", "02:15", "23:59"]) {
      const all = runs({ every: "day", at, timeZone }, "2026-01-01T12:00:00Z", 364);
      const days = new Set(all.map((time) => new Date(`${time}Z`).toLocaleDateString("en-CA", { timeZone })));
      assert.equal(days.size, 364, `${timeZone} ${at}`);
    }
  }
});

test("mistakes in the times are found at the start", () => {
  const fails = (schedule, message) => assert.throws(() => new Client("x", { intents: [] }).task({ name: "t", run() {}, ...schedule }), message);
  fails({ every: "year" }, /cannot run every "year"/);
  fails({ every: "day", at: "9:00" }, /a time such as "09:00"/);
  fails({ every: "day", at: "24:00" }, /a time/);
  fails({ every: "hour", at: "09:00" }, /a minute such as ":30"/);
  fails({ every: "day", on: "monday" }, /only have "on"/);
  fails({ every: "week", on: 1 }, /days such as "monday"/);
  fails({ every: "month", on: 32 }, /1 to 31/);
  fails({ every: "day", timeZone: "Berlin" }, /does not exist/);
  fails({ every: { seconds: 0.5 } }, /at least a second/);
  fails({ every: { minutes: "5" } }, /at least a second|needs numbers/);
  fails({ every: { minutes: 5 }, at: "09:00" }, /can only have/);
  const client = new Client("x", { intents: [] }).task({ name: "t", every: "day", run() {} });
  assert.throws(() => client.task({ name: "t", every: "day", run() {} }), /already exists/);
});

test("the clock starts tasks, never twice at once, and changes keep the time of the others", async () => {
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.parse("2026-01-01T00:00:00Z") });
  try {
    const log = [];
    // Lets what a task does come to an end.
    const tick = async (seconds) => {
      mock.timers.tick(seconds * 1000);
      for (let i = 0; i < 5; i++) await null;
    };
    let finish;
    const scheduler = new Scheduler("client", (_, run) => void run().catch((error) => log.push(error.message)));
    scheduler.add({ name: "fast", every: { seconds: 10 }, run: (client) => log.push(client) });
    scheduler.add({ name: "slow", every: { seconds: 15 }, run: () => new Promise((done) => ((finish = done), log.push("slow"))) });
    scheduler.add({ name: "far", every: "month", on: 20, timeZone: "UTC", run: () => log.push("far") });
    await tick(60);
    assert.deepEqual(log, [], "nothing runs before the bot is ready");
    scheduler.start();
    await tick(10);
    assert.deepEqual(log.splice(0), ["client"]);
    await tick(5);
    await tick(5);
    await tick(10);
    assert.deepEqual(log.splice(0), ["slow", "client", "client"]);
    assert.equal(scheduler.list().find(({ name }) => name === "slow").running, true);
    finish();
    await tick(0);
    // As after a reload: "fast" is the same, "slow" is gone.
    scheduler.registered.set("fast", { name: "fast", every: { seconds: 10 }, run() { throw new Error("oops"); } });
    scheduler.registered.delete("slow");
    await tick(5);
    scheduler.refresh();
    await tick(5);
    assert.deepEqual(log.splice(0), ["oops"]);
    scheduler.registered.delete("fast");
    scheduler.refresh();
    // Longer than a timer can be.
    for (let i = 0; i < 24 * 20; i++) mock.timers.tick(3_600_000);
    assert.deepEqual(log.splice(0), ["far"]);
    scheduler.stop();
    for (let i = 0; i < 24 * 32; i++) mock.timers.tick(3_600_000);
    assert.deepEqual(log, []);
  } finally {
    mock.timers.reset();
  }
});

test("runTask, tasks and files", async () => {
  const client = new Client("x", { intents: [] });
  const seen = [];
  task({ name: "t", every: "day", run: async (bot) => void seen.push(bot) })(client);
  await client.runTask("t");
  assert.equal(seen[0], client);
  assert.ok(client.tasks[0].next > new Date());
  await assert.rejects(client.runTask("x"), /no task "x". The bot has t/);
});

test("in tests, a task runs when the test says so", async () => {
  const folder = mkdtempSync(join(tmpdir(), "aypa-tasks-"));
  const at = (path) => JSON.stringify(new URL(`../dist/${path}`, import.meta.url).href);
  writeFileSync(
    join(folder, "t.mjs"),
    `import { testBot } from ${at("testing/index.js")};
    import { Client } from ${at("index.js")};
    const client = new Client(undefined, { intents: ["guilds"] });
    client.task({ name: "often", every: { seconds: 1 }, run: (client) => client.sendMessage(client.channels.keys().next().value, "Good morning!") });
    client.task({ name: "bad", every: "day", run() { throw new Error("oops"); } });
    const bot = await testBot(client);
    await new Promise((done) => setTimeout(done, 1200));
    const before = bot.messages.length;
    await bot.task("often");
    const errors = [];
    await bot.task("bad").catch((error) => errors.push(error.message));
    await bot.task("none").catch((error) => errors.push(error.message));
    console.log(JSON.stringify([before, bot.messages.map(({ content }) => content), errors]));
    bot.close();`,
  );
  try {
    const { stdout } = await promisify(execFile)(process.execPath, [join(folder, "t.mjs")]);
    assert.deepEqual(JSON.parse(stdout), [0, ["Good morning!"], ["oops", 'There is no task "none". The bot has often, bad']]);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
