import test from "node:test";
import assert from "node:assert/strict";
import { Client, GatewayError } from "../dist/index.js";
import { fake, until } from "./fake.js";
// Guild IDs whose shard is n for any total above n and below 1000
const gid = (n, k = 0) => String(BigInt(n + k * 1000) << 22n);
const idOf = (c) => c.got.find((p) => p.op === 2)?.d.shard?.[0] ?? 0;
const ready = (c, conns, base) => {
  const id = idOf(c);
  c.send(
    0,
    {
      user: { id: "80351110224678912", username: "Bot", discriminator: "0", avatar: null },
      guilds: [{ id: gid(id), unavailable: true }],
      session_id: "s" + id,
      resume_gateway_url: base + "/resume",
    },
    1,
    "READY",
  );
};
const guild = (id) => ({ id, name: "g" + id, roles: [], channels: [], threads: [], member_count: 1 });
const run = (
  name,
  { shards = 1, concurrency = 16, remaining = 999, opts, arrive = true, onIdentify, autoConnect = true },
  fn,
) =>
  test(name, { timeout: 40000 }, async () => {
    const st = { s: null, remaining };
    const s = (st.s = await fake(
      (q, send) =>
        q.url === "/gateway/bot"
          ? send(200, {
              url: s.base.replace("http", "ws"),
              shards,
              session_start_limit: {
                total: 1000,
                remaining: st.remaining,
                reset_after: 60000,
                max_concurrency: concurrency,
              },
            })
          : send(200, {}),
      {
        ownGateway: true,
        onIdentify: (c, conns) => {
          c.at = performance.now();
          if (onIdentify?.(c, conns)) return;
          ready(c, conns, s.base.replace("http", "ws"));
          if (arrive) c.send(0, guild(gid(idOf(c))), 2, "GUILD_CREATE");
        },
      },
    ));
    const c = new Client("tok", { intents: ["guilds"], rest: { baseURL: s.base, retries: 0 }, ...opts });
    const log = [],
      errs = [];
    c.on("disconnect", (d) => log.push(d));
    c.on("error", (e) => errs.push(e));
    let readies = 0;
    c.on("ready", () => readies++);
    try {
      if (autoConnect) await c.connect();
      await fn({ s, c, log, errs, st, readies: () => readies });
    } finally {
      c.close();
      s.close();
    }
  });
const by = (s, id) => s.conns.filter((c) => idOf(c) === id && c.got.some((p) => p.op === 2)).at(-1);
run("auto: opens what Discord recommends, one ready, all servers", { shards: 4 }, async ({ s, c, readies }) => {
  assert.equal(s.conns.length, 4);
  assert.deepEqual(s.conns.map((x) => x.got.find((p) => p.op === 2).d.shard).sort(), [
    [0, 4],
    [1, 4],
    [2, 4],
    [3, 4],
  ]);
  assert.equal(c.guilds.size, 4);
  assert.equal(readies(), 1);
  assert.equal(s.requests.length, 1);
  await assert.rejects(c.connect(), /already connected/);
  c.setStatus({ text: "x" });
  await until(() => s.conns.every((x) => x.got.some((p) => p.op === 3)));
  const w = c.waitFor("roleCreate");
  by(s, 3).send(0, { guild_id: gid(3), role: { id: "5", name: "r", permissions: "0" } }, 3, "GUILD_ROLE_CREATE");
  assert.equal((await w).guildId, gid(3));
});
run("one connection sends no shard", {}, async ({ s }) => {
  assert.equal(s.conns[0].got.find((p) => p.op === 2).d.shard, undefined);
});
run(
  "logins are 5 seconds apart, status goes with the login",
  { shards: 2, concurrency: 1, autoConnect: false },
  async ({ s, c, readies }) => {
    c.setStatus({ text: "x" });
    await c.connect();
    const [a, b] = s.conns;
    assert.ok(b.at - a.at >= 4950, String(b.at - a.at));
    assert.equal(readies(), 1);
    assert.equal(c.guilds.size, 2);
    assert.equal(b.got.find((p) => p.op === 2).d.presence.activities[0].state, "x");
  },
);
run(
  "a dropped connection resumes alone; a new session only cleans its own servers",
  { shards: 2 },
  async ({ s, c, log, readies }) => {
    by(s, 1).ws.terminate();
    await until(() => s.conns.length === 3 && s.conns[2].got.some((p) => p.op === 6));
    assert.deepEqual(
      log.map((d) => [d.shard, d.reconnecting]),
      [[1, true]],
    );
    assert.equal(s.conns[2].got.find((p) => p.op === 6).d.session_id, "s1");
    assert.equal(c.guilds.size, 2);
    const extra = gid(0, 1);
    by(s, 0).send(0, guild(extra), 3, "GUILD_CREATE");
    await until(() => c.guilds.has(extra));
    by(s, 0).ws.close(4009);
    await until(() => !c.guilds.has(extra), 20000);
    assert.deepEqual([...c.guilds.keys()].sort(), [gid(0), gid(1)].sort());
    await until(() => readies() === 2);
  },
);
run(
  "fixed number and split processes",
  { shards: 9, opts: { shards: { total: 4, ids: [1, 3] } } },
  async ({ s, c }) => {
    assert.deepEqual(s.conns.map(idOf).sort(), [1, 3]);
    assert.deepEqual([...c.guilds.keys()].sort(), [gid(1), gid(3)].sort());
  },
);
run("a number", { shards: 9, opts: { shards: 2 } }, async ({ s }) => {
  assert.equal(s.conns.length, 2);
});
run("too few logins left opens nothing", { shards: 5, remaining: 4, autoConnect: false }, async ({ s, c }) => {
  await assert.rejects(c.connect(), /Daily login limit/);
  assert.equal(s.conns.length, 0);
});
run(
  "one bad login closes all, and connect works again",
  {
    shards: 3,
    autoConnect: false,
    onIdentify: (x, conns) => idOf(x) === 2 && conns.length <= 3 && (x.ws.close(4014), true),
  },
  async ({ s, c, errs, log, readies }) => {
    await assert.rejects(c.connect(), (e) => e instanceof GatewayError && e.code === 4014);
    await until(() => s.conns.every((x) => x.closed));
    assert.equal(errs.length, 0);
    assert.equal(readies(), 0);
    assert.deepEqual(
      log.filter((d) => !d.reconnecting),
      [],
    );
    await c.connect();
    assert.equal(c.guilds.size, 3);
    assert.equal(readies(), 1);
  },
);
run("a fatal close later stops everything, reported once", { shards: 3 }, async ({ s, c, errs, log }) => {
  by(s, 1).ws.close(4004);
  await until(() => errs.length);
  await until(() => s.conns.every((x) => x.closed));
  assert.equal(errs.length, 1);
  assert.deepEqual(
    log.map((d) => [d.shard, d.reconnecting]),
    [[1, false]],
  );
});
run("closing while connecting", { shards: 3, concurrency: 1, autoConnect: false }, async ({ s, c, readies, errs }) => {
  const p = c.connect();
  const r = assert.rejects(p, /closed before/);
  await until(() => s.conns.length && c.guilds.size);
  c.close();
  await r;
  await new Promise((r) => setTimeout(r, 300));
  // The next connection may have been open already, waiting for its turn to log in.
  assert.equal(s.conns.filter(({ got }) => got.some(({ op }) => op === 2)).length, 1);
  assert.ok(s.conns.length <= 2);
  assert.ok(s.conns.every(({ closed }) => closed));
  assert.equal(readies(), 0);
  assert.equal(errs.length, 0);
});
run("closing at the moment a connection is ready", { shards: 3, concurrency: 1, autoConnect: false }, async ({ s, c }) => {
  c.on("raw", ({ t }) => t === "READY" && c.close());
  await assert.rejects(c.connect(), /closed before/);
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(s.conns.length, 1);
  assert.ok(s.conns[0].closed);
});
run(
  "servers with an outage do not block ready",
  { shards: 2, arrive: false, autoConnect: false },
  async ({ c, readies }) => {
    const t = Date.now();
    await c.connect();
    assert.ok(Date.now() - t < 9000);
    assert.equal(readies(), 1);
  },
);
test("invalid options", () => {
  for (const shards of [
    0,
    -1,
    1.5,
    "x",
    { total: 2, ids: [] },
    { total: 2, ids: [2] },
    { total: 2, ids: [0, 0] },
    null,
  ])
    if (shards !== null) assert.throws(() => new Client("t", { intents: [], shards }), /"shards" has to be/);
});
run(
  "a connection that drops in line gives up its place",
  { shards: 3, concurrency: 1, autoConnect: false },
  async ({ s, c }) => {
    await c.connect();
    const at = performance.now();
    for (const id of [0, 1, 2]) by(s, id).ws.close(4009);
    await until(() => s.conns.length === 6 && s.conns.slice(3).some((x) => x.at));
    await new Promise((r) => setTimeout(r, 300));
    const waiting = s.conns.slice(3).filter((x) => !x.at);
    assert.equal(waiting.length, 2);
    waiting[0].ws.terminate();
    await until(() => s.conns.slice(3).filter((x) => x.at).length === 3, 25000);
    const times = s.conns
      .slice(3)
      .filter((x) => x.at)
      .map((x) => x.at)
      .sort((a, b) => a - b);
    assert.equal(s.conns.length, 7);
    assert.ok(times[1] - times[0] >= 4950 && times[1] - times[0] < 7000, "no empty slot: " + (times[1] - times[0]));
    assert.ok(times[2] - times[1] >= 4950 && times[2] - times[1] < 7000, String(times[2] - times[1]));
    assert.ok(waiting[1].at === times[1]);
  },
);
run("guild.shard sends over the connection of its server", { shards: 2 }, async ({ s, c }) => {
  const { shard } = c.guilds.get(gid(1));
  assert.equal(shard.id, 1);
  assert.equal(shard.state, "ready");
  const d = { guild_id: gid(1), fields: ["status"] };
  await shard.send({ op: 43, d });
  const got = (id, op) => by(s, id).got.filter((p) => p.op === op);
  await until(() => got(1, 43).length === 1);
  assert.deepEqual(got(1, 43)[0].d, d);
  assert.equal(got(0, 43).length, 0);

  // A status is only for this connection, and comes back with a new session.
  await shard.send({ op: 3, d: { since: null, activities: [], status: "idle", afk: false } });
  await until(() => got(1, 3).length === 1);
  assert.equal(got(0, 3).length, 0);

  // The connection is gone, so nothing is sent. Afterwards the same object works again.
  by(s, 1).ws.terminate();
  await until(() => c.guilds.get(gid(1)).shard.state === "reconnecting");
  await assert.rejects(shard.send({ op: 43, d }), /not connected to Discord right now/);
  c.close();
  assert.throws(() => c.guilds.get(gid(1)).shard, /not connected/);
});
run("guild.shard waits for Discord's limit instead of losing the connection", {}, async ({ s, c, log }) => {
  const { shard } = c.guilds.get(gid(0));
  let sent = 0;
  const all = Array.from({ length: 105 }, () => shard.send({ op: 43, d: { guild_id: gid(0), fields: ["status"] } }).then(() => sent++));
  const lost = Promise.allSettled(all);
  await until(() => s.conns[0].got.filter((p) => p.op === 43).length === 100);
  assert.equal(sent, 100);
  // The rest fails with the connection, and does not wait forever.
  c.close();
  assert.equal((await lost).filter(({ status }) => status === "rejected").length, 5);
  assert.equal(log.length, 0);
});

test("the bot itself in a server, and what Discord says about voice channels", async (t) => {
  const G = "900000000000000001";
  const server = await fake((_, send) => send(200, {}), {
    onIdentify: (c) => {
      server.ready(c);
      c.send(0, { id: G, name: "g", roles: [], channels: [], threads: [], members: [{ user: { id: "80351110224678912", username: "Bot" }, roles: [], nick: "Me" }], voice_states: [], member_count: 1 }, 2, "GUILD_CREATE");
    },
    guilds: [G],
  });
  const client = new Client("t", { intents: ["guilds"], rest: { baseURL: server.base } });
  t.after(() => (client.close(), server.close()));
  await client.connect();
  const connection = server.conns[0];
  await until(() => client.guilds.has(G));
  const guild = client.guilds.get(G);
  assert.equal(guild.me.nickname, "Me");
  assert.equal(guild.members.size, 0);
  const info = guild.fetchVoiceInfo();
  await until(() => connection.got.some(({ op }) => op === 43));
  assert.deepEqual(connection.got.find(({ op }) => op === 43).d, { guild_id: G, fields: ["status", "voice_start_time"] });
  connection.send(0, { guild_id: "1", channels: [] }, 5, "CHANNEL_INFO");
  connection.send(0, { guild_id: G, channels: [{ id: "7", status: "", voice_start_time: 1_700_000_000 }, { id: "8" }] }, 6, "CHANNEL_INFO");
  assert.deepEqual([...(await info)], [
    ["7", { status: null, startedAt: new Date(1_700_000_000_000) }],
    ["8", { status: null, startedAt: null }],
  ]);
});

test("a role that is not cached yet is still a role in a channel's permissions", async (t) => {
  const answers = { "/channels/7": { id: "7", type: 0, guild_id: "1", permission_overwrites: [] }, "/guilds/1/roles": [{ id: "5" }] };
  const server = await fake((request, send) => (request.method === "PUT" ? send(204) : send(200, answers[request.url])));
  const client = new Client("t", { intents: [], rest: { baseURL: server.base } });
  t.after(() => (client.close(), server.close()));
  const channel = await client.fetchChannel("7");
  await channel.setPermissions("5", { deny: ["SendMessages"] });
  await channel.setPermissions("6", { allow: ["SendMessages"] });
  const bodies = server.requests.filter(({ method }) => method === "PUT").map(({ url, body }) => [url, JSON.parse(body)]);
  assert.deepEqual(bodies, [
    ["/channels/7/permissions/5", { type: 0, allow: "0", deny: "2048" }],
    ["/channels/7/permissions/6", { type: 1, allow: "2048", deny: "0" }],
  ]);
});
