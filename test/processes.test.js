import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { until } from "./fake.js";
import { discord, guildOf, start } from "./fixtures/processes/setup.js";

const alive = (pid) => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};

test("divides the connections, and every process knows which one it is", { timeout: 40_000 }, async (t) => {
  const { server, manager } = await start(t, { processes: 3 }, { recommended: 8 });
  assert.equal(manager.count, 3);
  assert.deepEqual(server.shards(), Array.from({ length: 8 }, (_, id) => [id, 8]));

  const infos = await server.call(0, "ask", "info");
  assert.deepEqual(infos.map(({ id, first, count }) => ({ id, first, count })), [
    { id: 0, first: true, count: 3 },
    { id: 1, first: false, count: 3 },
    { id: 2, first: false, count: 3 },
  ]);
  assert.equal(new Set(infos.map(({ pid }) => pid)).size, 3);
  assert.deepEqual(infos.map(({ guilds }) => guilds.length), [2, 3, 3]);
  // Only the process that has the server answers.
  for (let shard = 0; shard < 8; shard++) {
    const { guilds } = await server.call(7, "askGuild", guildOf(shard), "info");
    assert.ok(guilds.includes(guildOf(shard)));
  }
  const connections = (await server.call(0, "ask", "connections")).flat();
  assert.deepEqual(connections.map(({ id, state, guildCount }) => [id, state, guildCount]), Array.from({ length: 8 }, (_, id) => [id, "ready", 1]));
  assert.ok(connections.every(({ latency }) => latency >= 0 && latency < 1000));
});

test("a small bot gets as many connections as processes, in multiples of what Discord says", { timeout: 40_000 }, async (t) => {
  const { server } = await start(t, { processes: 3 }, { recommended: 2 });
  assert.deepEqual(server.shards(), [[0, 4], [1, 4], [2, 4], [3, 4]]);
});

test("auto: one process for a small bot, which can send requests before it connects", { timeout: 40_000 }, async (t) => {
  const { server, manager } = await start(t, undefined, { recommended: 3, env: { EARLY: "1" } });
  assert.equal(manager.count, 1);
  assert.deepEqual(server.shards(), [[0, 3], [1, 3], [2, 3]]);
  assert.equal(server.requests[0].url, "/early");
});

test("auto: one process for every 4 connections", { timeout: 40_000 }, async (t) => {
  const { manager } = await start(t, undefined, { recommended: 5 });
  assert.equal(manager.count, 2);
});

test("questions that nobody can answer fail, and say why", { timeout: 40_000 }, async (t) => {
  const { server, manager } = await start(t, { processes: 2 });
  await assert.rejects(server.call(0, "ask", "fails"), /Process 1 did not answer "fails": no luck/);
  await assert.rejects(server.call(0, "ask", "unknown"), /did not answer "unknown": it has no answer/);
  await assert.rejects(server.call(0, "ask", "function"), /could not be cloned/);
  await assert.rejects(server.call(0, "ask", "silent", null, { seconds: 0.2 }), /it took longer than 0\.2 seconds/);
  await assert.rejects(server.call(0, "askGuild", "abc", "info"), /not a server ID/);

  // The process ends before it answers, and the next one can be asked as soon as it is there.
  const crash = once(manager, "crash");
  await assert.rejects(server.call(0, "ask", "crash", 1), /Process 1 did not answer "crash": it stopped/);
  assert.deepEqual(await crash, [{ process: 1, reason: "it ended with code 3", restartsIn: 1 }]);
  assert.equal((await server.call(0, "ask", "info")).length, 2);
});

test("a bot that closes itself ends its process, and is not started again", { timeout: 40_000 }, async (t) => {
  const { server, manager } = await start(t, { processes: 2 });
  manager.on("crash", () => assert.fail("That was no crash"));
  const [, { pid }] = await server.call(0, "ask", "info");
  await server.call(0, "ask", "close", 1);
  await until(() => !alive(pid));
  await new Promise((resolve) => setTimeout(resolve, 1500));
  assert.deepEqual(server.shards(), [[0, 2]]);
  await assert.rejects(server.call(0, "ask", "info"), /Process 1 did not answer "info": it was stopped/);
});

test("the processes end when the one that started them is gone", { timeout: 40_000 }, async (t) => {
  const server = await discord();
  t.after(() => server.close());
  const file = new URL("fixtures/processes/start.mjs", import.meta.url);
  const manager = spawn(process.execPath, [file.pathname.replace(/^\/(?=[A-Z]:)/, "")], { env: { ...process.env, BASE: server.base }, stdio: ["ignore", "pipe", "inherit"] });
  await once(manager.stdout, "data");
  const pids = (await server.call(0, "ask", "info")).map(({ pid }) => pid);
  assert.ok(pids.every(alive));
  manager.kill("SIGKILL");
  await until(() => !pids.some(alive) && !server.open().length);
});
