import test from "node:test";
import assert from "node:assert/strict";
import { inspect } from "node:util";
import { Client, ComponentInteraction, Message, FormInteraction, button, row } from "../dist/index.js";
import { fake, until } from "./fake.js";
const U = { id: "80351110224678912", username: "u", discriminator: "0", avatar: null },
  V = { ...U, id: "80351110224678913" };
const G = "900000000000000001",
  CH = "600000000000000001",
  REPLY = "500000000000000009";
const M = { id: REPLY, channel_id: CH, content: "hi", author: U, embeds: [], attachments: [] };
let n = 0;
const ix = (type, data, o = {}) => ({
  id: "90000000000000000" + n++,
  application_id: "70000000000000000",
  type,
  token: "itok" + n,
  guild_id: G,
  channel: { id: CH },
  member: { user: U, roles: [], permissions: "0" },
  locale: "en-US",
  data,
  ...o,
});
const by = (u) => ({ member: { user: u, roles: [], permissions: "0" } });
const cmd = (name) => ix(2, { id: "1", type: 1, name }),
  click = (id, o = {}) => ix(3, { custom_id: id, component_type: 2 }, { message: M, ...o });
const run = (name, fn, { handler, intents = ["guilds", "guildMessages"], opts } = {}) =>
  test(name, { timeout: 25000 }, async () => {
    const s = await fake(
      handler ??
        ((q, send) =>
          q.url.endsWith("with_response=true")
            ? send(200, { interaction: { response_message_id: REPLY } })
            : q.url.endsWith("/callback")
              ? send(204)
              : send(200, M)),
      opts,
    );
    const c = new Client("tok", { intents, rest: { baseURL: s.base, retries: 0 } });
    const errs = [];
    c.on("error", (e) => errs.push(e));
    let seq = 2;
    const push = async (d, t = "INTERACTION_CREATE") => {
      const got = new Promise((r) => c.once("raw", r));
      s.conns.at(-1).send(0, d, seq++, t);
      await got;
      await new Promise(setImmediate);
    };
    const reqs = () =>
      s.requests
        .filter((r) => r.url !== "/gateway/bot")
        .map((r) => [r.method, r.url, r.body ? JSON.parse(r.body) : undefined]);
    try {
      await fn({ s, c, push, reqs, errs });
      assert.deepEqual(errs, []);
    } finally {
      c.close();
      s.close();
    }
  });
const comps = [row(button({ id: "yes", label: "Y" }))];
const settle = () => new Promise((r) => setTimeout(r, 400));
run("status: at login, changes, limit, reconnects", async ({ s, c }) => {
  const three = (i) =>
    s.conns[i].got
      .filter((p) => p.op === 3)
      .map((p) => p.d.activities[0]?.state ?? p.d.activities[0]?.name ?? p.d.status);
  c.setStatus({ type: "watching", text: "12 servers", status: "idle" });
  await c.connect();
  assert.deepEqual(s.conns[0].got.find((p) => p.op === 2).d.presence, {
    since: null,
    afk: false,
    status: "idle",
    activities: [{ type: 3, name: "12 servers" }],
  });
  assert.deepEqual(three(0), []);
  c.setStatus({ text: "a" });
  await until(() => three(0).length === 1);
  c.setStatus({ text: "b" });
  c.setStatus({ text: "c" });
  await until(() => three(0).length === 2, 8000);
  assert.deepEqual(three(0), ["a", "c"], "only the latest one is sent");
  assert.deepEqual(s.conns[0].got.at(-1).d.activities, [{ type: 4, name: "Custom Status", state: "c" }]);
  s.conns[0].ws.terminate();
  await until(() => s.conns[1] && three(1).length === 1, 9000);
  assert.deepEqual(three(1), ["c"]);
  assert.equal(s.conns[1].got.find((p) => p.op !== 1).op, 6);
  assert.throws(() => c.setStatus({ type: "streaming", text: "x" }), /url/);
  assert.throws(() => c.setStatus({ type: "nope", text: "x" }), /Unknown status/);
});
run("no presence unless one is set", async ({ s, c }) => {
  await c.connect();
  assert.ok(!("presence" in s.conns[0].got.find((p) => p.op === 2).d));
});
run("waitForClick on a reply: only the user, before handlers, then handlers again", async ({ c, push, reqs }) => {
  const got = [],
    other = [];
  c.component("*", (i, id) => {
    other.push([id, i.user.id]);
  });
  c.command({
    name: "ask",
    description: "d",
    async run(i) {
      await i.reply({ content: "?", components: comps });
      const a = await i.waitForClick({ seconds: 5 });
      got.push(a);
      await a.update("ok");
      got.push(await i.waitForClick({ filter: (x) => x.customId === "b", anyone: true }));
    },
  });
  await c.connect();
  await push(cmd("ask"));
  await settle();
  assert.match(reqs()[0][1], /callback\?with_response=true$/);
  await push(click("yes", by(V)));
  assert.equal(got.length, 0);
  assert.deepEqual(other, [["yes", V.id]]);
  await push(click("yes", { message: { ...M, id: "1" } }));
  assert.equal(got.length, 0, "another message");
  await push(click("yes"));
  await settle();
  assert.ok(got[0] instanceof ComponentInteraction);
  assert.equal(other.length, 2);
  await push(click("a"));
  await push(click("b", by(V)));
  await settle();
  assert.equal(got[1].customId, "b");
  assert.equal(other.length, 3);
  await push(click("yes"));
  assert.equal(other.length, 4);
});
run("waitForClick after defer, without a reply, after update, on a message", async ({ c, push, reqs }) => {
  const out = [];
  c.command({
    name: "d",
    description: "d",
    async run(i) {
      await assert.rejects(i.waitForClick(), /no reply yet/);
      await i.defer();
      await i.editReply({ content: "x", components: comps });
      out.push(await i.waitForClick());
    },
  });
  c.command({
    name: "plain",
    description: "d",
    async run(i) {
      await i.reply("x");
      out.push(await i.waitForClick());
    },
  });
  c.component("page", async (i) => {
    await i.update("p2");
    out.push(await i.waitForClick());
  });
  await c.connect();
  await push(cmd("d"));
  await settle();
  await push(click("yes"));
  await settle();
  assert.equal(out.length, 1);
  await push(cmd("plain"));
  await settle();
  assert.deepEqual(
    reqs()
      .at(-1)
      .slice(0, 2)
      .map((x) => x.replace(/itok\d+/, "T")),
    ["GET", "/webhooks/70000000000000000/T/messages/@original"],
  );
  await push(click("yes"));
  await settle();
  assert.equal(out.length, 2);
  await push(click("page"));
  await settle();
  await push(click("yes"));
  await settle();
  assert.equal(out.length, 3);
  const m = await c.sendMessage(CH, "x");
  const w = m.waitForClick({ userId: V.id });
  await push(click("yes"));
  await push(click("yes", by(V)));
  assert.equal((await w).user.id, V.id);
});
run("waitForMessage and waitFor", async ({ c, push }) => {
  await c.connect();
  await push(
    { id: G, name: "g", roles: [], channels: [{ id: CH, type: 0 }], threads: [], member_count: 1 },
    "GUILD_CREATE",
  );
  const ch = c.channels.get(CH);
  const w = ch.waitForMessage({ userId: U.id, filter: (m) => m.content.length > 1 });
  const say = (o) => push({ ...M, guild_id: G, ...o }, "MESSAGE_CREATE");
  let done;
  w.then(() => {
    done = true;
  });
  await say({ author: { ...U, bot: true } });
  await say({ author: V });
  await say({ channel_id: "1" });
  await say({ content: "x" });
  assert.equal(done, undefined);
  await say({ content: "yes" });
  const m = await w;
  assert.ok(m instanceof Message);
  assert.equal(m.content, "yes");
  const u = c.waitFor("channelUpdate", { filter: (now, old) => now.name !== old.name });
  await push({ id: CH, type: 0, guild_id: G, name: "new" }, "CHANNEL_UPDATE");
  assert.equal((await u).name, "new");
  await assert.rejects(c.waitFor("memberAdd"), /guildMembers intent/);
  await assert.rejects(c.waitFor("channelCreate", { seconds: 0 }), /seconds/);
  await assert.rejects(c.waitFor("channelCreate", { seconds: Infinity }), /seconds/);
  const bad = c.waitFor("channelCreate", {
    filter() {
      throw new Error("oops");
    },
  });
  const r = assert.rejects(bad, /oops/);
  await push({ id: "61", type: 0, guild_id: G }, "CHANNEL_CREATE");
  await r;
});
run("time out, close, and many waits without warnings", async ({ c, s }) => {
  const warnings = [];
  process.on("warning", (w) => warnings.push(w));
  await c.connect();
  const t = Date.now();
  assert.equal(await c.waitFor("channelCreate", { seconds: 0.2 }), undefined);
  assert.ok(Date.now() - t >= 190);
  const all = Promise.all(Array.from({ length: 50 }, () => c.waitFor("channelCreate", { seconds: 1000 })));
  c.close();
  assert.deepEqual(new Set(await all), new Set([undefined]));
  await settle();
  assert.deepEqual(warnings, []);
  assert.ok(!inspect(c, { depth: 1 }).includes("waiters"));
});
run("askForm with text, menus and files", async ({ c, push, reqs }) => {
  let form,
    late = 0;
  c.form("*", () => {
    late++;
  });
  c.command({
    name: "f",
    description: "d",
    async run(i) {
      form = await i.askForm({
        title: "T",
        fields: {
          why: { label: "Why" },
          size: { type: "select", label: "Size", options: ["s", "m"], required: false },
          who: { type: "user", label: "Who", max: 2 },
          pic: { type: "file", label: "Pic", required: false, max: 3 },
        },
      });
      await form.reply("ok");
    },
  });
  await c.connect();
  await push(cmd("f"));
  await settle();
  const { type, data } = reqs()[0][2];
  assert.equal(type, 9);
  assert.deepEqual(
    data.components.map((x) => x.component),
    [
      { type: 4, custom_id: "why", style: 1 },
      {
        type: 3,
        custom_id: "size",
        options: [
          { label: "s", value: "s" },
          { label: "m", value: "m" },
        ],
        min_values: 0,
        required: false,
      },
      { type: 5, custom_id: "who", max_values: 2 },
      { type: 19, custom_id: "pic", required: false, min_values: 0, max_values: 3 },
    ],
  );
  const label = (component) => ({ type: 18, id: 1, component });
  const sub = ix(5, {
    custom_id: data.custom_id,
    components: [
      label({ type: 4, custom_id: "why", value: "w" }),
      label({ type: 3, custom_id: "size", values: ["m"] }),
      label({ type: 5, custom_id: "who", values: [V.id] }),
      label({ type: 19, custom_id: "pic", values: ["33"] }),
    ],
    resolved: { attachments: { 33: { id: "33", filename: "a.png" } } },
  });
  await push(sub);
  await settle();
  assert.ok(form instanceof FormInteraction);
  assert.deepEqual(form.fields, { why: "w" });
  assert.deepEqual(form.values, { size: ["m"], who: [V.id] });
  assert.equal(form.files.pic[0].filename, "a.png");
  assert.equal(late, 0);
  assert.equal(reqs().at(-1)[2].type, 4);
  await push(sub);
  assert.equal(late, 1);
});
run("a final disconnect reaches waitFor and ends other waits", async ({ s, c, errs }) => {
  await c.connect();
  const d = c.waitFor("disconnect"),
    other = c.waitFor("channelCreate");
  s.conns[0].ws.close(4004);
  assert.equal((await d)?.reconnecting, false);
  assert.equal(await other, undefined);
  await settle();
  assert.equal(errs.length, 1);
  errs.length = 0;
});
run("close drops a delayed status", async ({ s, c }) => {
  await c.connect();
  c.setStatus({ text: "a" });
  c.setStatus({ text: "b" });
  const timers = () => process.getActiveResourcesInfo().filter((x) => x === "Timeout").length;
  const before = timers();
  c.close();
  assert.ok(timers() < before);
  await new Promise((r) => setTimeout(r, 4300));
  assert.ok(s.conns[0].got.filter((p) => p.op === 3).length <= 1);
});
