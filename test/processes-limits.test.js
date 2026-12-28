import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { startProcesses } from "../dist/processes/index.js";
import { Client } from "../dist/index.js";
import { until } from "./fake.js";
import { start } from "./fixtures/processes/setup.js";

const file = (name) => new URL(`fixtures/processes/${name}`, import.meta.url);

test("all processes log in through one queue", { timeout: 40_000 }, async (t) => {
  const { server } = await start(t, { processes: 3 }, { concurrency: 1 });
  const times = server.open().map(({ at }) => at).sort((a, b) => a - b);
  assert.equal(times.length, 3);
  for (let i = 1; i < times.length; i++) assert.ok(times[i] - times[i - 1] > 4800, `${times[i] - times[i - 1]} ms apart`);
});

test("all processes share 50 requests per second", { timeout: 40_000 }, async (t) => {
  const { server } = await start(t, { processes: 3 });
  // The first request of a process takes longer, which would blur the times.
  await server.call(0, "ask", "send", 1);
  await new Promise((resolve) => setTimeout(resolve, 1100));
  const before = server.requests.length;
  await server.call(0, "ask", "send", 50);
  const times = server.requests.slice(before).filter(({ url }) => url.startsWith("/users/")).map(({ at }) => at);
  assert.equal(times.length, 150);
  // 50 at once, 50 a second later and 50 after two.
  assert.ok(times.at(-1) - times[0] > 1700, `${times.at(-1) - times[0]} ms`);
  for (let i = 50; i < times.length; i++) assert.ok(times[i] - times[i - 50] > 500, `${times[i] - times[i - 50]} ms for 51 requests`);
});

test("when Discord blocks one process, all of them wait", { timeout: 40_000 }, async (t) => {
  let blockedAt;
  const { server } = await start(t, { processes: 2 }, {
    answer: ({ url, at }, send) => {
      if (!url.startsWith("/users/") || blockedAt) return false;
      blockedAt = at;
      send(429, { global: true, retry_after: 1.5 });
    },
  });
  await server.call(0, "ask", "send", 1);
  const before = server.requests.length;
  await server.call(0, "ask", "send", 3);
  const later = server.requests.filter(({ url, at }) => url.startsWith("/users/") && at > blockedAt + 100);
  assert.ok(before && later.length >= 7);
  assert.ok(later.every(({ at }) => at - blockedAt > 1400));
});

test("restarts one process after another, and lets each clean up", { timeout: 40_000 }, async (t) => {
  const { server, manager } = await start(t, { processes: 2 }, { env: { CLEAN_UP: "1" } });
  manager.on("crash", () => assert.fail("That was no crash"));
  const old = (await server.call(0, "ask", "info")).map(({ pid }) => pid);
  let fewest = 2;
  const watch = setInterval(() => (fewest = Math.min(fewest, server.open().length)), 5);
  await server.call(0, "restart");
  const cleanedUp = () => server.requests.map(({ url }) => url).filter((url) => url.startsWith("/cleaned-up/"));
  await until(() => cleanedUp().length === 2);
  // The second process is still starting, so this waits for it instead of doing it all again.
  await manager.restart();
  clearInterval(watch);
  assert.equal(fewest, 1);
  const infos = await server.call(1, "ask", "info");
  assert.ok(infos.every(({ pid }) => !old.includes(pid)));
  assert.deepEqual(cleanedUp(), ["/cleaned-up/0", "/cleaned-up/1"]);
});

test("a rejection for good while others still log in stops the start", { timeout: 40_000 }, async (t) => {
  const world = { concurrency: 1, identify: (connection) => void setTimeout(() => connection.ws.close(4004), 500) && false };
  await assert.rejects(start(t, { processes: 2 }, world), /Discord rejected the bot token/);
});

test("a broken update only stops one process, which comes back once it is repaired", { timeout: 40_000 }, async (t) => {
  const { server, manager } = await start(t, { processes: 2 });
  const [, { pid }] = await server.call(0, "ask", "info");
  let crashes = 0;
  manager.on("crash", () => crashes++);
  process.env.BROKEN = "1";
  try {
    await assert.rejects(manager.restart(), /Process 0 stopped: it ended with code 1/);
    await until(() => crashes === 2);
    assert.deepEqual(server.shards(), [[1, 2]]);
  } finally {
    delete process.env.BROKEN;
  }
  // The question waits for the new process.
  const infos = await server.call(1, "ask", "info");
  assert.equal(infos[1].pid, pid);
  assert.deepEqual(server.shards(), [[0, 2], [1, 2]]);
});

test("stops everything when Discord rejects the bot for good", { timeout: 40_000 }, async (t) => {
  for (const env of [{}, { CATCH: "1" }]) {
    const { server, manager } = await start(t, { processes: 2 }, { env });
    manager.on("crash", () => assert.fail("Starting again cannot help"));
    server.open()[1].ws.close(4004);
    const [error] = await once(manager, "error");
    assert.match(error.message, /Discord rejected the bot token/);
    await until(() => !server.open().length);
    await assert.rejects(manager.restart(), /were stopped/);
  }
});

test("a start that fails says why, and leaves nothing running", { timeout: 40_000 }, async (t) => {
  const fails = async (message, options, world) => {
    const error = await start(t, options, world).then(() => assert.fail("It started"), (reason) => reason);
    assert.match(error.message, message);
    await until(() => !error.server.open().length);
  };
  await fails(/Daily login limit/, { processes: 3 }, { remaining: 2 });
  await fails(/3 processes need at least 3 connections, but the `shards` option is 2/, { processes: 3 }, { env: { SHARDS: "2" } });
  await fails(/Discord rejected the bot token/, { processes: 2 }, { answer: (_, send) => void send(401, { message: "401: Unauthorized", code: 0 }) });
  // Also when only the second one fails, and when the bot catches the error.
  const second = { identify: (connection) => connection.got[0].d.shard[0] === 1 && void connection.ws.close(4014) };
  await fails(/Privileged intents are not enabled/, { processes: 2 }, second);
  await fails(/Privileged intents are not enabled/, { processes: 2 }, { ...second, env: { CATCH: "1" } });
  await fails(/Process 0 stopped: it ended with code 0/, { processes: 2 }, { file: file("nothing.mjs") });
  await fails(/Process 0 stopped: it ended with code 1/, { processes: 2 }, { file: file("missing.mjs") });
  await fails(/Process 0 stopped/, { processes: 2 }, { file: file("itself.mjs") });
  await assert.rejects(startProcesses(file("app.mjs"), { processes: 0 }), /"processes" has to be/);
});

test("with one process, everything works the same", async () => {
  const { processes } = new Client("tok", { intents: [] });
  assert.deepEqual([processes.id, processes.count, processes.first], [0, 1, true]);
  const object = { list: [1] };
  processes
    .answer("copy", (data) => ({ same: data === object, data }))
    .answer("function", () => () => {})
    .answer("silent", () => new Promise(() => {}));
  assert.deepEqual(await processes.ask("copy", object), [{ same: false, data: object }]);
  assert.deepEqual(await processes.askGuild("1", "copy", object), { same: false, data: object });
  assert.throws(() => processes.answer("copy", () => 1), /already is an answer/);
  await assert.rejects(processes.ask("unknown"), /Process 0 did not answer "unknown": it has no answer/);
  await assert.rejects(processes.ask("function"), /could not be cloned/);
  await assert.rejects(processes.ask("copy", () => {}), /could not be cloned/);
  await assert.rejects(processes.ask("silent", null, { seconds: 0.05 }), /it took longer than 0\.05 seconds/);
  assert.throws(() => processes.restart(), /startProcesses\(\)/);
});
