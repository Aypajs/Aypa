import test from "node:test";
import assert from "node:assert/strict";
import { Client, DiscordAPIError, RateLimitError } from "../dist/index.js";
import { fake } from "./fake.js";
const mk = (s, rest = {}) => new Client("Bot tok", { intents: [], rest: { baseURL: s.base, ...rest } }).rest;
const run = (name, handler, fn) =>
  test(name, { concurrency: true, timeout: 30000 }, async () => {
    const s = await fake(handler);
    try {
      await fn(s);
    } finally {
      s.close();
    }
  });
// real fixed-window limiter; counts violations
const limiter = (limit, windowMs, hash) => {
  let n = 0,
    reset = 0;
  const st = { hits: 0, max: 0, cur: 0 };
  st.handler = (r, send) => {
    const now = performance.now();
    if (now >= reset) {
      n = 0;
      reset = now + windowMs;
    }
    const after = (reset - now) / 1000;
    st.max = Math.max(st.max, ++st.cur);
    const h = (rem) => ({
      "x-ratelimit-limit": limit,
      "x-ratelimit-remaining": rem,
      "x-ratelimit-reset-after": after.toFixed(3),
      "x-ratelimit-bucket": hash,
    });
    const over = ++n > limit;
    const rem = Math.max(0, limit - n);
    setTimeout(
      () => {
        st.cur--;
        if (over) {
          st.hits++;
          send(429, { retry_after: after, global: false, message: "x" }, h(0));
        } else send(200, { ok: 1 }, h(rem));
      },
      20 + Math.random() * 30,
    );
  };
  return st;
};
const L = limiter(5, 500, "abc");
run("stays inside bucket, in parallel", L.handler, async (s) => {
  const r = mk(s);
  await Promise.all(Array.from({ length: 21 }, () => r.post("/channels/123456789012345678/messages", { body: {} })));
  assert.equal(s.requests.length, 21 + L.hits);
  assert.ok(L.hits <= 1, "429s: " + L.hits);
  assert.ok(L.max >= 4, "parallel " + L.max);
});
run(
  "different channels are independent",
  (q, send) =>
    setTimeout(
      send,
      200,
      200,
      {},
      { "x-ratelimit-limit": 1, "x-ratelimit-remaining": 0, "x-ratelimit-reset-after": 5, "x-ratelimit-bucket": "b" },
    ),
  async (s) => {
    const r = mk(s),
      t = performance.now();
    await Promise.all(["1", "2", "3"].map((i) => r.get(`/channels/12345678901234567${i}`)));
    assert.ok(performance.now() - t < 1500);
  },
);
run(
  "two routes sharing a bucket share the limit",
  (q, send) =>
    send(
      200,
      {},
      {
        "x-ratelimit-limit": 1,
        "x-ratelimit-remaining": 0,
        "x-ratelimit-reset-after": 0.6,
        "x-ratelimit-bucket": "same",
      },
    ),
  async (s) => {
    const r = mk(s);
    await r.get("/channels/1/a");
    await r.get("/channels/1/b");
    await new Promise((f) => setTimeout(f, 700));
    const t = performance.now();
    await Promise.all([r.get("/channels/1/a"), r.get("/channels/1/b")]);
    assert.ok(performance.now() - t >= 550);
  },
);
let g = 0;
run(
  "global 429 pauses everything then retries",
  (q, send) =>
    g++
      ? send(200, { ok: 1 })
      : send(429, { retry_after: 0.4, global: true, message: "" }, { "x-ratelimit-global": "true" }),
  async (s) => {
    const r = mk(s);
    const a = r.get("/a");
    await new Promise((f) => setTimeout(f, 100));
    await r.get("/b");
    await a;
    assert.equal(s.requests.length, 3);
    assert.ok(s.requests[1].at - s.requests[0].at >= 380);
  },
);
run(
  "50/s global limit",
  (q, send) => send(200, {}),
  async (s) => {
    const r = mk(s);
    // Opening the connections takes time, and would make the first ones look late.
    await Promise.all(Array.from({ length: 50 }, (_, i) => r.get("/warm" + i)));
    await new Promise((f) => setTimeout(f, 1100));
    await Promise.all(Array.from({ length: 120 }, (_, i) => r.get("/x" + i)));
    const a = s.requests.slice(50).map((x) => x.at);
    for (let i = 50; i < a.length; i++) assert.ok(a[i] - a[i - 50] > 700, "burst at " + i);
  },
);
run(
  "long limits reject",
  (q, send) => send(429, { retry_after: 600, global: false, message: "" }),
  async (s) => {
    const r = mk(s);
    await assert.rejects(r.get("/channels/1"), (e) => e instanceof RateLimitError && e.retryAfter > 500000);
    await assert.rejects(r.get("/channels/1"), RateLimitError);
    assert.equal(s.requests.length, 1);
  },
);
run(
  "cloudflare 429",
  (q, send, all) => (all.length > 1 ? send(200, { ok: 1 }) : send(429, "<html>", { "retry-after": "1" })),
  async (s) => {
    assert.deepEqual(await mk(s).get("/z"), { ok: 1 });
  },
);
let k = 0;
run(
  "GET retries 5xx",
  (q, send) => (k++ < 1 ? send(502, "bad") : send(200, { ok: 1 })),
  async (s) => {
    assert.deepEqual(await mk(s).get("/x"), { ok: 1 });
  },
);
run(
  "POST never repeats",
  (q, send) => send(500, {}),
  async (s) => {
    await assert.rejects(mk(s).post("/x"), DiscordAPIError);
    assert.equal(s.requests.length, 1);
  },
);
run(
  "timeout",
  () => {},
  async (s) => {
    await assert.rejects(mk(s, { timeout: 200, retries: 0 }).get("/x"), /GET \/x failed/);
  },
);
run(
  "errors are readable and hide tokens",
  (q, send) =>
    send(400, {
      code: 50035,
      message: "Invalid Form Body",
      errors: { embeds: { 0: { title: { _errors: [{ message: "Too long" }] } } } },
    }),
  async (s) => {
    await assert.rejects(mk(s).post("/webhooks/123456789012345678/SECRET", {}), (e) => {
      assert.equal(e.code, 50035);
      assert.match(e.message, /embeds\.0\.title: Too long/);
      assert.ok(!JSON.stringify(e).includes("SECRET") && !e.message.includes("SECRET"));
      return true;
    });
  },
);
run(
  "files, reason, query, 204, auth",
  (q, send) => send(204),
  async (s) => {
    const r = mk(s);
    assert.equal(
      await r.post("/f", {
        body: { a: 1 },
        files: [
          { name: "a.txt", data: "hello" },
          { name: "b.bin", data: new Uint8Array([65, 66]) },
        ],
        reason: "é",
        query: { x: 1, y: undefined },
      }),
      undefined,
    );
    const q = s.requests[0];
    assert.equal(q.url, "/f?x=1");
    assert.equal(q.headers.authorization, "Bot tok");
    assert.equal(q.headers["x-audit-log-reason"], "%C3%A9");
    assert.equal(
      q.headers["user-agent"],
      `DiscordBot (https://github.com/Aypajs/Aypa, ${JSON.parse((await import("node:fs")).readFileSync(new URL("../package.json", import.meta.url))).version})`,
    );
    assert.match(q.body, /name="files\[0\]"; filename="a.txt"[\s\S]*hello/);
    assert.match(q.body, /name="payload_json"\r\n\r\n{"a":1}/);
  },
);

// Runs in its own process, because fetch() has one setting for all of them.
const connections = async (before) => {
  const s = await fake((_, send) => send(200, { ok: 1 }));
  // Without this, the server itself would ask to close the connection after 5 seconds.
  s.server.keepAliveTimeout = 0;
  let opened = 0;
  s.server.on("connection", () => opened++);
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  const code = `${before}
    import { Client } from "./dist/index.js";
    const { rest } = new Client("tok", { intents: [], rest: { baseURL: ${JSON.stringify(s.base)} } });
    await rest.get("/users/@me");
    await new Promise((done) => setTimeout(done, 5500));
    await rest.get("/users/@me");`;
  try {
    await promisify(execFile)(process.execPath, ["--input-type=module", "-e", code], { timeout: 15000 });
  } finally {
    s.close();
  }
  return opened;
};
test("keeps the connection open between requests, and still ends the process", { concurrency: true, timeout: 20000 }, async () => {
  assert.equal(await connections(""), 1);
});
test("leaves someone's own settings for fetch() alone", { concurrency: true, timeout: 20000 }, async () => {
  // Newer versions of Node.js have two places for them.
  const own = `void globalThis.Response;
    const keys = [2, 1].map((version) => Symbol.for("undici.globalDispatcher." + version)).filter((key) => globalThis[key]);
    const { constructor: Agent } = globalThis[keys[0]];
    for (const key of keys) globalThis[key] = new Agent({ keepAliveTimeout: 1000 });`;
  assert.equal(await connections(own), 2);
});
