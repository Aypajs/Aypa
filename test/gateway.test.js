import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { inspect } from "node:util";
import { Client, GatewayError, Message } from "../dist/index.js";
import { fake, until } from "./fake.js";
const msg = (o = {}) => ({
  id: "175928847299117063",
  channel_id: "123456789012345678",
  content: "!ping",
  author: { id: "80351110224678912", username: "u", global_name: "U", discriminator: "0", avatar: "a_x" },
  embeds: [],
  attachments: [],
  edited_timestamp: null,
  guild_id: "9",
  ...o,
});
const run = (name, opts, fn, handler) =>
  test(name, { timeout: 40000 }, async () => {
    const s = await fake(handler, opts);
    const c = new Client("tok", { intents: ["guilds", "messageContent"], rest: { baseURL: s.base, retries: 0 } });
    c.log = [];
    c.on("disconnect", (d) => c.log.push(d));
    try {
      await fn(s, c);
    } finally {
      c.close();
      s.close();
    }
  });
test("all", { concurrency: true }, async (t) => {
  await Promise.all([
    run(
      "ready, events, reply",
      {},
      async (s, c) => {
        let ready = 0;
        c.on("ready", () => ready++);
        assert.throws(() => c.user, /not available/);
        await c.connect();
        assert.equal(ready, 1);
        assert.equal(c.user.tag, "Bot#1234");
        await assert.rejects(c.connect(), /already/);
        const id = s.conns[0].got.find((p) => p.op === 2).d;
        assert.equal(id.intents, 32769);
        assert.match(s.conns[0].url, /v=10&encoding=json/);
        assert.ok(!inspect(c, { depth: 9, showHidden: true }).includes('tok"'), "token leak");
        const got = new Promise((r) => c.once("messageCreate", r));
        s.conns[0].send(0, msg(), 2, "MESSAGE_CREATE");
        const m = await got;
        assert.equal(m.content, "!ping");
        assert.equal(m.author.tag, "u");
        assert.equal(m.author.displayName, "U");
        assert.equal(m.createdAt.getTime(), 1462015105796);
        assert.match(m.author.avatarURL, /\.gif$/);
        const r = await m.reply("hi @everyone");
        assert.ok(r instanceof Message);
        const b = JSON.parse(s.requests.at(-1).body);
        assert.deepEqual(b, {
          content: "hi @everyone",
          allowed_mentions: { parse: ["roles", "users"], replied_user: true },
          message_reference: { message_id: m.id },
        });
        await m.react("👍");
        assert.match(s.requests.at(-1).url, /reactions\/%F0%9F%91%8D\/@me$/);
        await m.edit({
          content: "x",
          files: [{ name: "a.txt", data: "z" }],
          allowedMentions: { everyone: true, users: ["5"] },
        });
        assert.match(s.requests.at(-1).body, /"parse":\["everyone","roles"\],"users":\["5"\]/);
        await m.delete("why");
        assert.equal(s.requests.at(-1).method, "DELETE");
        await assert.rejects(c.sendMessage("..", "x"));
        await assert.rejects(c.sendMessage(undefined, "x"));
        const del = [];
        c.on("messageDelete", (d) => del.push(d.id));
        s.conns[0].send(0, { ids: ["1", "2"], channel_id: "3" }, 3, "MESSAGE_DELETE_BULK");
        await until(() => del.length === 2);
      },
      (q, send) => (q.method === "PUT" || q.method === "DELETE" ? send(204) : send(200, msg())),
    ),
    run("handler errors reach error event, connection survives", {}, async (s, c) => {
      const errs = [];
      c.on("error", (e) => errs.push(e.message));
      c.on("messageCreate", async () => {
        throw new Error("async");
      });
      c.on("messageUpdate", () => {
        throw new Error("sync");
      });
      await c.connect();
      s.conns[0].send(0, msg(), 2, "MESSAGE_CREATE");
      s.conns[0].send(0, msg(), 3, "MESSAGE_UPDATE");
      await until(() => errs.length === 2);
      assert.deepEqual(errs.sort(), ["async", "sync"]);
      assert.equal(c.log.length, 0);
    }),
    run("resumes after drop", {}, async (s, c) => {
      await c.connect();
      s.conns[0].send(0, msg(), 7, "MESSAGE_CREATE");
      await once(c, "messageCreate");
      s.conns[0].ws.terminate();
      await until(() => s.conns[1]?.got.length);
      assert.deepEqual(s.conns[1].got[0], { op: 6, d: { token: "tok", session_id: "sess1", seq: 7 } });
      assert.match(s.conns[1].url, /^\/resume/);
      assert.equal(c.log[0].reconnecting, true);
      assert.equal(s.requests.length, 1);
    }),
    run("zombie detection", { interval: 200, noAck: true }, async (s, c) => {
      await c.connect();
      await until(() => s.conns[1]?.got.some((p) => p.op === 6));
      assert.match(c.log[0].reason, /heartbeats/);
    }),
    run("answers op 1 and heartbeats with seq", { interval: 1500 }, async (s, c) => {
      await c.connect();
      s.conns[0].send(1);
      await until(() => s.conns[0].got.filter((p) => p.op === 1).length >= 4);
      assert.equal(s.conns[0].got.at(-1).d, 1);
      assert.equal(s.conns.length, 1);
    }),
    run("op 9 false starts a new session, 5s after last identify", {}, async (s, c) => {
      let n = 0;
      c.on("ready", () => n++);
      const t = Date.now();
      await c.connect();
      s.conns[0].send(9, false);
      await until(() => n === 2);
      assert.ok(Date.now() - t > 4900);
      assert.equal(s.conns[1].got.find((p) => p.op !== 1).op, 2);
    }),
    run("4009 drops the session", {}, async (s, c) => {
      await c.connect();
      s.conns[0].ws.close(4009);
      await until(() => s.requests.length === 2);
    }),
    run("bad token via close code", { onIdentify: (x) => x.ws.close(4004) }, async (s, c) => {
      await assert.rejects(c.connect(), (e) => e instanceof GatewayError && e.code === 4004);
      await new Promise((r) => setTimeout(r, 1200));
      assert.equal(s.conns.length, 1);
      assert.equal(c.log.length, 0);
    }),
    run(
      "bad token via http",
      { ownGateway: true },
      async (s, c) => {
        await assert.rejects(c.connect(), /rejected the bot token/);
      },
      (q, send) => send(401, { message: "401: Unauthorized", code: 0 }),
    ),
    run("disallowed intents names them", { onIdentify: (x) => x.ws.close(4014) }, async (s, c) => {
      await assert.rejects(c.connect(), /Turn on messageContent in/);
    }),
    run("fatal after ready", {}, async (s, c) => {
      let e;
      c.on("error", (x) => (e = x));
      await c.connect();
      s.conns[0].ws.close(4004);
      await until(() => e);
      assert.equal(c.log[0].reconnecting, false);
    }),
    run("login limit refuses", { remaining: 0 }, async (s, c) => {
      await assert.rejects(c.connect(), /Daily login limit/);
      assert.equal(s.conns.length, 0);
    }),
    run(
      "close during connect, then reconnect",
      {
        onIdentify: (x, all) =>
          all.length > 1 &&
          x.send(
            0,
            {
              user: { id: "1", username: "b", discriminator: "0" },
              guilds: [],
              session_id: "s",
              resume_gateway_url: "ws://127.0.0.1:1",
            },
            1,
            "READY",
          ),
      },
      async (s, c) => {
        const p = c.connect();
        await until(() => s.conns[0]?.got.length);
        c.close();
        await assert.rejects(p, /closed before/);
        await c.connect();
        assert.equal(c.user.username, "b");
      },
    ),
  ]);
});
test("bad options", () => {
  assert.throws(() => new Client(undefined, { intents: [] }), /token is required/);
  assert.throws(() => new Client("x"), /intents/);
  assert.throws(() => new Client("x", { intents: ["nope"] }), /Unknown intent "nope"/);
});
run("op 7 reconnects immediately, session kept", {}, async (s, c) => {
  await c.connect();
  const real = globalThis.setTimeout,
    delays = [];
  globalThis.setTimeout = (f, ms, ...a) => {
    if (/#reconnect/.test(new Error().stack)) delays.push(ms);
    return real(f, ms, ...a);
  };
  try {
    s.conns[0].send(7);
    await until(() => s.conns[1]?.got[0]?.op === 6);
  } finally {
    globalThis.setTimeout = real;
  }
  assert.deepEqual(delays, [0]);
  await until(() => s.conns[0].closed);
  assert.equal(s.conns[0].closed, 4000);
});
