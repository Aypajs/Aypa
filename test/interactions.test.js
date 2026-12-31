import test from "node:test";
import assert from "node:assert/strict";
import { inspect } from "node:util";
import {
  Client,
  User,
  Message,
  Member,
  Role,
  Channel,
  CommandInteraction,
  ComponentInteraction,
  button,
  row,
  select,
} from "../dist/index.js";
import { fake, until } from "./fake.js";
const U = { id: "80351110224678912", username: "u", discriminator: "0", avatar: null };
const M = {
  id: "175928847299117063",
  channel_id: "123456789012345678",
  content: "hi",
  author: U,
  embeds: [],
  attachments: [],
};
let n = 0;
const ix = (type, data, o = {}) => ({
  id: "90000000000000000" + n++,
  application_id: "70000000000000000",
  type,
  token: "itok" + n,
  version: 1,
  guild_id: "9",
  channel: { id: "8" },
  member: { user: U, roles: ["1"], permissions: "0" },
  locale: "en-US",
  data,
  ...o,
});
const run = (name, fn, handler, options = {}) =>
  test(name, { timeout: 20000 }, async () => {
    const s = await fake(
      handler ??
        ((q, send) =>
          q.url === "/applications/@me"
            ? send(200, { id: "70000000000000000" })
            : q.url.includes("/commands")
              ? send(200, [])
              : q.url.endsWith("/callback") || q.method === "DELETE"
                ? send(204)
                : send(200, M)),
    );
    const c = new Client("tok", { intents: [], rest: { baseURL: s.base, retries: 0 }, ...options });
    c.errs = [];
    c.on("error", (e) => c.errs.push(e));
    let seq = 2;
    const push = (d) => s.conns[0].send(0, d, seq++, "INTERACTION_CREATE");
    const reqs = () =>
      s.requests
        .filter((r) => r.url !== "/gateway/bot")
        .map((r) => ({ m: r.method, u: r.url, b: /^[[{]/.test(r.body) ? JSON.parse(r.body) : r.body }));
    try {
      await fn({ s, c, push, reqs });
      assert.deepEqual(c.unexpected ?? [], []);
    } finally {
      c.close();
      s.close();
    }
  });
run("a busy bot does not hold up answers, which Discord does not count to its 50 requests a second", async ({ s, c, push }) => {
  const times = {};
  c.command({
    name: "busy",
    description: "d",
    run: async (command) => {
      const start = performance.now();
      // The last of these have to wait for a second.
      const others = Promise.all(Array.from({ length: 60 }, (_, i) => c.rest.get(`/users/${i}`)));
      await command.reply("a");
      await command.editReply("b");
      await command.followUp("c");
      await command.deleteReply();
      times.answers = performance.now() - start;
      await others;
      times.others = performance.now() - start;
    },
  });
  await c.connect();
  push(ix(2, { id: "1", name: "busy", type: 1 }));
  await until(() => times.others);
  assert.ok(times.others > 700, `the bot was not busy: ${times.others} ms`);
  assert.ok(times.answers < times.others - 300, `${times.answers} of ${times.others} ms`);
  assert.equal(s.requests.filter(({ url }) => url.startsWith("/webhooks/")).length, 3);
});
run("slash command: options, reply, defaults", async ({ c, push, reqs }) => {
  let got;
  c.command({
    name: "roll",
    description: "d",
    options: {},
    async run(i, o) {
      got = [i, o];
      await i.reply({ content: "ok", ephemeral: true });
      await i.followUp("more");
      await i.editReply("changed");
      await i.deleteReply();
    },
  });
  await c.connect();
  const d = ix(2, {
    id: "1",
    type: 1,
    name: "roll",
    options: [
      { name: "n", type: 4, value: 6 },
      { name: "who", type: 6, value: U.id },
      { name: "ch", type: 7, value: "5" },
      { name: "r", type: 8, value: "6" },
      { name: "m", type: 9, value: "6" },
      { name: "f", type: 11, value: "7" },
      { name: "b", type: 5, value: false },
    ],
    resolved: {
      users: { [U.id]: U },
      channels: { 5: { id: "5", name: "c" } },
      roles: { 6: { id: "6" } },
      attachments: { 7: { id: "7" } },
    },
  });
  push(d);
  await until(() => reqs().length === 4 || c.errs.length);
  assert.deepEqual(c.errs, []);
  const [i, o] = got;
  assert.ok(i instanceof CommandInteraction);
  assert.equal(o.n, 6);
  assert.ok(o.who instanceof User);
  assert.equal(o.ch.name, "c");
  assert.equal(o.r.id, "6");
  assert.equal(o.m.id, "6");
  assert.equal(o.f.id, "7");
  assert.equal(o.b, false);
  assert.equal(i.user.id, U.id);
  assert.equal(i.guildId, "9");
  assert.equal(i.channelId, "8");
  assert.equal(i.responded, true);
  assert.ok(!inspect(i, { depth: 9 }).includes("Client"));
  const r = reqs();
  const hook = `/webhooks/70000000000000000/${d.token}`;
  assert.deepEqual(r[0], {
    m: "POST",
    u: `/interactions/${d.id}/${d.token}/callback`,
    b: {
      type: 4,
      data: { content: "ok", flags: 64, allowed_mentions: { parse: ["roles", "users"], replied_user: true } },
    },
  });
  assert.deepEqual(
    r.slice(1).map((x) => x.m + x.u),
    [`POST${hook}`, `PATCH${hook}/messages/@original`, `DELETE${hook}/messages/@original`],
  );
});
run(
  "double replies, wrong order, defer, failed reply can be retried",
  async ({ c, push, reqs }) => {
    let done;
    c.command({
      name: "a",
      description: "d",
      async run(i) {
        await assert.rejects(i.editReply("x"), /no reply yet/);
        await assert.rejects(i.followUp("x"), /no reply yet/);
        await assert.rejects(i.reply("fail"), /Invalid/);
        assert.equal(i.responded, false);
        const both = await Promise.allSettled([i.defer({ ephemeral: true }), i.reply("x")]);
        assert.deepEqual(
          both.map((x) => x.status),
          ["fulfilled", "rejected"],
        );
        assert.match(both[1].reason.message, /deferred. Use editReply/);
        const m = await i.editReply("x");
        assert.ok(m instanceof Message);
        assert.equal(m.guildId, "9");
        await assert.rejects(i.reply("x"), /already answered/);
        done = true;
      },
    });
    await c.connect();
    push(ix(2, { id: "1", type: 1, name: "a" }));
    await until(() => done || c.errs.length);
    assert.deepEqual(c.errs, []);
    assert.deepEqual(reqs()[1].b, { type: 5, data: { flags: 64 } });
  },
  (q, send) =>
    q.body.includes("fail")
      ? send(400, { code: 50035, message: "Invalid Form Body" })
      : q.url.endsWith("callback")
        ? send(204)
        : send(200, M),
);
run("subcommands, context menus", async ({ c, push }) => {
  const got = [];
  c.command({ name: "tag add", description: "d", run: (i, o) => got.push([i.commandName, o.x]) }).command({
    name: "tag admin wipe",
    description: "d",
    run: (i) => got.push(i.commandName),
  });
  c.command({ type: "user", name: "Info", run: (i, u) => got.push(u.id) }).command({
    type: "message",
    name: "Info",
    run: (i, m) => got.push([m.content, m.guildId]),
  });
  await c.connect();
  push(
    ix(2, { type: 1, name: "tag", options: [{ type: 1, name: "add", options: [{ name: "x", type: 3, value: "v" }] }] }),
  );
  push(ix(2, { type: 1, name: "tag", options: [{ type: 2, name: "admin", options: [{ type: 1, name: "wipe" }] }] }));
  push(ix(2, { type: 2, name: "Info", target_id: U.id, resolved: { users: { [U.id]: U } } }));
  push(ix(2, { type: 3, name: "Info", target_id: M.id, resolved: { messages: { [M.id]: M } } }));
  await until(() => got.length === 4);
  assert.deepEqual(got, [["tag add", "v"], "tag admin wipe", U.id, ["hi", "9"]]);
});
run("components, wildcards, update, modal round trip", async ({ c, push, reqs }) => {
  const got = [];
  c.component("vote:*", (i, rest) => {
    got.push(["any", rest]);
    return i.update("voted");
  })
    .component("vote:yes", (i, rest) => {
      got.push(["exact", rest]);
      return i.showForm({
        id: "form:1",
        title: "T",
        fields: { why: { label: "Why?", style: "paragraph", required: false } },
      });
    })
    .component("vote:big:*", (i, r) => {
      got.push(["big", r, i.values, i.message.content]);
      return i.deferUpdate();
    });
  c.form("form:*", (i, rest) => {
    got.push([rest, i.fields]);
    return i.reply("thanks");
  });
  await c.connect();
  const b = (id, x) => ix(3, { custom_id: id, component_type: 2, ...x }, { message: M });
  push(b("vote:no"));
  push(b("vote:yes"));
  push(b("vote:big:7", { component_type: 3, values: ["a", "b"] }));
  push(b("other"));
  push(
    ix(5, {
      custom_id: "form:1",
      components: [
        { type: 18, id: 1, component: { type: 4, id: 2, custom_id: "why", value: "because" } },
        { type: 1, id: 3, components: [{ type: 4, id: 4, custom_id: "old", value: "o" }] },
        { type: 18, id: 5, component: { type: 3, id: 6, custom_id: "s", values: ["1"] } },
      ],
    }),
  );
  await until(() => reqs().length === 4 || c.errs.length);
  assert.deepEqual(c.errs, []);
  assert.deepEqual(got, [
    ["any", "no"],
    ["exact", ""],
    ["big", "7", ["a", "b"], "hi"],
    ["1", { why: "because", old: "o" }],
  ]);
  assert.deepEqual(
    reqs()
      .map((r) => r.b.type)
      .sort(),
    [4, 6, 7, 9],
  );
  assert.deepEqual(reqs().find((r) => r.b.type === 9).b.data, {
    custom_id: "form:1",
    title: "T",
    components: [{ type: 18, label: "Why?", component: { type: 4, custom_id: "why", style: 2, required: false } }],
  });
});
run("autocomplete", async ({ c, push, reqs }) => {
  c.command({
    name: "w",
    description: "d",
    options: {
      city: {
        type: "string",
        description: "d",
        autocomplete: async (t) => Array.from({ length: 40 }, (_, k) => t + k),
      },
    },
    run() {},
  });
  await c.connect();
  push(ix(4, { type: 1, name: "w", options: [{ name: "city", type: 3, value: "Lo", focused: true }] }));
  await until(() => reqs().length);
  const { type, data } = reqs()[0].b;
  assert.equal(type, 8);
  assert.equal(data.choices.length, 25);
  assert.deepEqual(data.choices[0], { name: "Lo0", value: "Lo0" });
});
run("interactionCreate, handler errors, unknown interactions", async ({ c, push }) => {
  const seen = [];
  c.on("interactionCreate", (i) => seen.push(i.constructor.name));
  c.command({
    name: "bad",
    description: "d",
    run() {
      throw new Error("sync");
    },
  });
  c.component("x", async () => {
    throw new Error("async");
  });
  await c.connect();
  push(ix(2, { type: 1, name: "bad" }));
  push(ix(3, { custom_id: "x", component_type: 2 }, { message: M, member: undefined, guild_id: undefined, user: U }));
  push(ix(2, { type: 1, name: "unknown" }));
  push(ix(5, { custom_id: "nobody", components: [] }));
  push(ix(99, {}));
  await until(() => seen.length === 4 && c.errs.length === 2);
  assert.deepEqual(c.errs.map((e) => e.message).sort(), ["async", "sync"]);
  assert.deepEqual(seen, ["CommandInteraction", "ComponentInteraction", "CommandInteraction", "FormInteraction"]);
});
run("syncCommands body", async ({ c, reqs }) => {
  await assert.rejects(c.syncCommands(), /no commands/);
  const f = () => {};
  c.command({
    name: "roll",
    description: "Roll",
    guildOnly: true,
    defaultMemberPermissions: 1n << 13n,
    options: {
      why: { type: "string", description: "w", choices: ["a", { name: "B", value: "b" }], maxLength: 5 },
      n: { type: "integer", description: "n", required: true, min: 1, max: 9 },
    },
    run: f,
  });
  c.command({ name: "tag add", description: "Add", run: f })
    .command({ name: "tag admin wipe", description: "Wipe", run: f })
    .command({ name: "tag admin list", description: "List", run: f })
    .command({ type: "user", name: "Info", run: f });
  await c.syncCommands({ guildId: "42" });
  await c.syncCommands();
  const r = reqs();
  assert.deepEqual(
    r.map((x) => x.m + x.u),
    [
      "GET/applications/@me",
      "GET/applications/70000000000000000/guilds/42/commands?with_localizations=true",
      "PUT/applications/70000000000000000/guilds/42/commands",
      "GET/applications/@me",
      "GET/applications/70000000000000000/commands?with_localizations=true",
      "PUT/applications/70000000000000000/commands",
    ],
  );
  const base = { default_member_permissions: null, nsfw: false };
  const sub = (name, description) => ({ type: 1, name, description, options: [] });
  assert.deepEqual(r[2].b, [
    {
      type: 1,
      name: "roll",
      description: "Roll",
      options: [
        { type: 4, name: "n", description: "n", required: true, min_value: 1, max_value: 9 },
        {
          type: 3,
          name: "why",
          description: "w",
          required: false,
          choices: [
            { name: "a", value: "a" },
            { name: "B", value: "b" },
          ],
          max_length: 5,
        },
      ],
      default_member_permissions: "8192",
      nsfw: false,
    },
    {
      type: 1,
      name: "tag",
      description: "/tag",
      options: [
        sub("add", "Add"),
        { type: 2, name: "admin", description: "/tag admin", options: [sub("wipe", "Wipe"), sub("list", "List")] },
      ],
      ...base,
    },
    { type: 2, name: "Info", ...base },
  ]);
});
test("registration mistakes", () => {
  const c = new Client("t", { intents: [] });
  const add = (name, o) => () => c.command({ name, description: "d", run() {}, ...o });
  add("a b")();
  assert.throws(add("a b"), /already registered/);
  assert.throws(add("a"), /cannot both/);
  assert.throws(add("a b c"), /cannot both/);
  assert.throws(add("a c", { guildOnly: true }), /same default/);
  assert.throws(add("w x y z"), /too many/);
  add("a c")();
  add("ab")();
  c.component("x", () => {});
  assert.throws(() => c.component("x", () => {}), /already has/);
});
test("builders", () => {
  assert.throws(() => button({ label: "x" }), /either/);
  assert.throws(() => select({ id: "x" }), /either/);
  const j = (x) => JSON.parse(JSON.stringify(x));
  assert.deepEqual(
    j(row(button({ id: "a", label: "A", style: "danger", emoji: "👍" }), button({ url: "https://x.y", label: "L" }))),
    {
      type: 1,
      components: [
        { type: 2, style: 4, custom_id: "a", label: "A", emoji: { name: "👍" } },
        { type: 2, style: 5, url: "https://x.y", label: "L" },
      ],
    },
  );
  assert.deepEqual(j(select({ id: "s", options: ["a", { label: "B", value: "b", emoji: "<a:hi:123>" }], max: 2 })), {
    type: 3,
    custom_id: "s",
    options: [
      { label: "a", value: "a" },
      { label: "B", value: "b", emoji: { id: "123", name: "hi", animated: true } },
    ],
    max_values: 2,
  });
  assert.equal(select({ id: "s", type: "role" }).type, 6);
});
