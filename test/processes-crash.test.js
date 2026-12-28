import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { until } from "./fake.js";
import { start } from "./fixtures/processes/setup.js";

test("gives up on a bot that crashes again and again", { timeout: 60_000 }, async (t) => {
  let crashes = 0;
  const { server, manager } = await start(t, { processes: 2 }, { env: { CRASH_AFTER_READY: "1" } });
  manager.on("crash", () => crashes++);
  const [error] = await once(manager, "error");
  assert.match(error.message, /Process 1 crashed 6 times in a row\. The last time, it ended with code 4/);
  assert.equal(crashes, 5);
  await until(() => !server.open().length);
});

for (const [name, env, logins] of [
  ["a process that crashes while others still log in comes back", "CRASH_WHILE_STARTING", 3],
  ["a bot can ask for a restart while some processes still log in", "RESTART_WHILE_STARTING", 4],
]) {
  test(name, { timeout: 40_000 }, async (t) => {
    let first = true;
    const { server } = await start(t, { processes: 2 }, {
      concurrency: 1,
      env: { [env]: "1" },
      answer({ url }, send) {
        if (url !== "/first-time") return false;
        send(200, first ? { url } : {});
        first = false;
      },
    });
    await until(() => server.conns.filter(({ at }) => at).length === logins && server.open().length === 2, 25_000);
    assert.deepEqual(server.shards(), [[0, 2], [1, 2]]);
  });
}
