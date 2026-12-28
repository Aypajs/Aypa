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
