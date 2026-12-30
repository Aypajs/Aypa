import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import * as A from "../dist/index.js";
import { voice } from "../dist/voice/index.js";
import { fake, until } from "./fake.js";
const { Client, UserError } = A;
const G = "900",
  ANN = "1",
  JOE = "2",
  KIM = "3",
  SAM = "4",
  dist = pathToFileURL(path.resolve("dist/index.js")).href;
const run = (name, fn, app = { id: "77", owner: { id: ANN } }) =>
  test(name, { timeout: 9000 }, async () => {
    let apps = 0,
      fail = false;
    const s = await fake(
      (q, send) => {
        if (q.url === "/applications/@me") {
          apps++;
          return fail ? send(500, {}) : send(200, app);
        }
        send(204);
      },
      { guilds: [] },
    );
    const c = new Client("tok", { intents: ["guilds"], rest: { baseURL: s.base, retries: 0 } });
    const errs = [];
    c.on("error", (e) => errs.push(e));
    let n = 2;
    const use = async (name, user = ANN, o = {}, data = {}) => {
      const k = s.requests.length;
      s.conns
        .at(-1)
        .send(
          0,
          {
            id: String(900 + n),
            application_id: "77",
            type: 2,
            token: "t",
            guild_id: G,
            app_permissions: "0",
            channel: { id: "8", type: 0 },
            member: { user: { id: user, username: "u", discriminator: "0" }, roles: [], permissions: "0" },
            locale: "en-US",
            data: { id: "1", type: 1, name, ...data },
            ...o,
          },
          n++,
          "INTERACTION_CREATE",
        );
      await until(() => s.requests.slice(k).some((r) => r.url.includes("/callback")));
      return JSON.parse(s.requests.findLast((r) => r.url.includes("/callback"))?.body ?? "{}").data?.content;
    };
    try {
      await fn({
        c,
        s,
        use,
        errs,
        apps: () => apps,
        fail: (v) => {
          fail = v;
        },
        start: () => c.connect(),
      });
    } finally {
      c.close();
      s.close();
    }
  });
const folder = (files) => {
  const d = fs.mkdtempSync(path.join("test", "tmp-"));
  for (const [n, t] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(d, n)), { recursive: true });
    fs.writeFileSync(path.join(d, n), t);
  }
  return d;
};
run("files", async ({ c, use, start, errs }) => {
  const d = folder({
    "commands/general/PingCommand.js": `import { command } from "${dist}"; export default command({ name: "ping", category: "general", description: "P", run: (i) => i.reply("Pong " + (i.client.commands.length)) });`,
    "commands/list.js": `import { command, component, form } from "${dist}"; export default [command({ name: "a", description: "A", options: { x: { type: "integer", description: "x" } }, run: (i, { x }) => i.reply("x" + x) }), command({ type: "user", name: "Who", run: (i, u) => i.reply(u.id) }), component("c:*", (i, r) => i.reply(r)), form("f", () => {})];`,
    "commands/old.js": `export default (client) => client.command({ name: "old", description: "O", run: (i) => i.reply("old") });`,
    "events/Ready.js": `import { event } from "${dist}"; export default event({ name: "ready", once: true, run: async (client) => { globalThis.seen = client; } });`,
    "events/Raw.js": `import { event } from "${dist}"; export default event({ name: "raw", async run(client, packet) { if (packet.t === "INTERACTION_CREATE") throw new Error("from event"); } });`,
    "events/bad/index.cjs": `exports.default = [() => {}]; exports.__esModule = true;`,
  });
  try {
    await c.load(path.join(d, "commands"), path.join(d, "events"));
    assert.deepEqual(c.commands, [
      { type: "slash", name: "ping", description: "P", category: "general", ownerOnly: false, typed: false, aliases: [] },
      { type: "slash", name: "a", description: "A", category: null, ownerOnly: false, typed: false, aliases: [] },
      { type: "user", name: "Who", description: null, category: null, ownerOnly: false, typed: false, aliases: [] },
      { type: "slash", name: "old", description: "O", category: null, ownerOnly: false, typed: false, aliases: [] },
    ]);
    await start();
    assert.equal(globalThis.seen, c);
    assert.equal(await use("ping"), "Pong 4");
    await until(() => errs.length);
    assert.equal(errs[0].message, "from event");
    errs.length = 0;
    assert.equal(await use("old"), "old");
  } finally {
    fs.rmSync(d, { recursive: true });
  }
  const b = folder({ "x.js": "export default 5" }),
    e = folder({ "x.js": "export default [() => {}, 5]" });
  try {
    await assert.rejects(c.load(b), /default export has to be a command\(\)/);
    await assert.rejects(c.load(e), /default export has to be/);
  } finally {
    for (const x of [b, e]) fs.rmSync(x, { recursive: true });
  }
});
run("owner", async ({ c, use, start, apps, fail, errs }) => {
  c.command({ name: "o", description: "o", ownerOnly: true, cooldown: 60, run: (i) => i.reply("ok") });
  await start();
  const n = apps();
  fail(true);
  await use("o");
  await until(() => errs.length);
  fail(false);
  errs.length = 0;
  assert.match(await use("o", JOE), /Only the owner/);
  assert.equal(await use("o"), "ok");
  assert.match(await use("o"), /again/);
  assert.equal(apps() - n, 2);
});
run(
  "team",
  async ({ c }) => {
    assert.deepEqual(await Promise.all([ANN, JOE, KIM, SAM, "9"].map((id) => c.isOwner(id))), [
      true,
      true,
      false,
      false,
      false,
    ]);
  },
  {
    id: "77",
    owner: { id: "9" },
    team: {
      owner_user_id: ANN,
      members: [
        { role: "admin", membership_state: 2, user: { id: ANN } },
        { role: "developer", membership_state: 2, user: { id: JOE } },
        { role: "read_only", membership_state: 2, user: { id: KIM } },
        { role: "admin", membership_state: 1, user: { id: SAM } },
      ],
    },
  },
);
run("bot permissions", async ({ c, use, start }) => {
  const P = A.Permissions;
  c.command({
    name: "b",
    description: "b",
    botPermissions: ["BanMembers", "KickMembers"],
    cooldown: 60,
    run: (i) => i.reply("ok"),
  });
  await start();
  assert.equal(await use("b"), "I need more permissions in this channel for that: Ban Members, Kick Members.");
  assert.equal(
    await use("b", ANN, { app_permissions: String(P.KickMembers) }),
    "I need more permissions in this channel for that: Ban Members.",
  );
  assert.equal(await use("b", ANN, { app_permissions: String(P.Administrator) }), "ok");
  assert.equal(await use("b", JOE, { guild_id: undefined }), "ok");
  assert.throws(
    () => c.command({ name: "z", description: "z", botPermissions: ["Nope"], run() {} }),
    /Unknown permission "Nope"/,
  );
});
run("cooldown uses", async ({ c, use, start }) => {
  c.command({ name: "c", description: "c", cooldown: { seconds: 0.4, uses: 3 }, run: (i) => i.reply("ok") });
  for (const uses of [0, 1.5, -1])
    assert.throws(
      () => c.command({ name: "z", description: "z", cooldown: { seconds: 1, uses }, run() {} }),
      /whole number/,
    );
  await start();
  for (const u of [ANN, ANN, JOE, ANN]) assert.equal(await use("c", u), "ok");
  assert.match(await use("c"), /again/);
  assert.equal(await use("c", JOE), "ok");
  await new Promise((r) => setTimeout(r, 450));
  assert.equal(await use("c"), "ok");
});
test("plugins", () => {
  const c = new Client("x", { intents: ["guilds"] });
  let closed = 0;
  assert.equal(
    c.use({
      name: "p",
      setup: (x) => {
        assert.equal(x, c);
        return 5;
      },
      close: () => closed++,
    }),
    5,
  );
  assert.throws(() => c.use({ name: "p", setup() {} }), /already in use/);
  assert.throws(
    () =>
      c.use({
        name: "q",
        setup() {
          throw new Error("no");
        },
      }),
    /no/,
  );
  c.use({ name: "q", setup() {} });
  c.close();
  assert.equal(closed, 1);
  assert.equal(c.hasIntent("guilds"), true);
  assert.equal(c.hasIntent("guildMessages"), false);
  void voice;
  void UserError;
});
