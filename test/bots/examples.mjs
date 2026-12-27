// Runs the bots in examples/ on the imitation Discord
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import fs, { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fake, until } from "../fake.js";
const G = "900";
const msg = { id: "5", channel_id: "8", content: "", author: { id: "5", username: "u" }, embeds: [], attachments: [] };
async function run(file, fn, env = {}) {
  const s = await fake(
    (q, send) =>
      q.url === "/applications/@me"
        ? send(200, { id: "77" })
        : q.url.includes("/commands")
          ? send(200, [])
          : q.url.endsWith("/threads")
            ? send(200, { id: "70", type: 12, name: "t", guild_id: G, parent_id: "8" })
            : q.url.includes("/callback")
              ? send(204)
              : send(200, msg),
    {
      guilds: [G],
      onIdentify: (c) => {
        s.ready(c);
        c.send(
          0,
          {
            id: G,
            name: "H",
            owner_id: "1",
            roles: [],
            emojis: [],
            stickers: [],
            features: [],
            channels: [{ id: "8", type: 0, name: "c" }],
            threads: [],
            members: [],
            voice_states: [],
            member_count: 1,
          },
          2,
          "GUILD_CREATE",
        );
      },
    },
  );
  const hook = `data:text/javascript,import{registerHooks}from"node:module";const f=fetch;globalThis.fetch=(u,o)=>f(String(u).replace("https://discord.com/api/v10",${JSON.stringify(s.base)}),o);`;
  const p = spawn(process.execPath, ["--import", hook, "examples/" + file], {
    env: { ...process.env, BOT_TOKEN: "t", ...env },
  });
  let out = "";
  for (const o of [p.stdout, p.stderr])
    o.on("data", (d) => {
      out += d;
    });
  let n = 3;
  const send = async (type, data, user = "1", url = "/callback") => {
    const k = s.requests.length;
    s.conns
      .at(-1)
      .send(
        0,
        {
          id: String(900 + n),
          application_id: "77",
          type,
          token: "t",
          guild_id: G,
          app_permissions: "8",
          channel: { id: "8", type: 0 },
          channel_id: "8",
          member: {
            user: { id: user, username: "ann", discriminator: "0" },
            roles: [],
            joined_at: null,
            permissions: "8",
          },
          locale: "en-US",
          data,
          ...(type !== 2 && { message: msg }),
        },
        n++,
        "INTERACTION_CREATE",
      );
    await until(() => s.requests.slice(k).some((r) => r.url.includes(url)));
    return s.requests.slice(k);
  };
  const body = (r) => JSON.parse(r.findLast((x) => x.url.includes("/callback")).body).data;
  try {
    await until(() => out.includes("is online") || p.exitCode !== null);
    assert.match(out, /is online/, out);
    assert.ok(s.requests.some((r) => r.method === "PUT"));
    await fn({ send, body, s });
    console.log("ok", file);
  } catch (e) {
    console.log("FAILED", file, e.stack, out);
    process.exitCode = 1;
  } finally {
    p.kill();
    await new Promise((r) => p.once("exit", r));
    s.close();
  }
}
const db = join(mkdtempSync(join(tmpdir(), "aypa-")), "coins.db");
const cmd = (name, options = [], resolved) => ({ id: "1", type: 1, name, options, resolved });
await Promise.all([
  run("music.mjs", async ({ send, body }) => {
    assert.match(
      body(await send(2, cmd("volume", [{ name: "percent", type: 4, value: 50 }]))).content,
      /Nothing is playing/,
    );
    assert.match(body(await send(3, { custom_id: "music:pause", component_type: 2 })).content, /Nothing is playing/);
  }),
  run("tickets.mjs", async ({ send, body }) => {
    const role = { 50: { id: "50", name: "Team", permissions: "0", position: 1, color: 0, colors: {} } };
    assert.equal(
      body(await send(2, cmd("tickets", [{ name: "team", type: 8, value: "50" }], { roles: role }))).components[0]
        .components[0].custom_id,
      "ticket:open:50",
    );
    assert.equal(body(await send(3, { custom_id: "ticket:open:50", component_type: 2 })).custom_id, "ticket:form:50");
    const f = (id, value) => ({ type: 18, component: { type: 4, custom_id: id, value } });
    const r = await send(
      5,
      { custom_id: "ticket:form:50", components: [f("topic", "Help"), f("problem", "It broke")] },
      "1",
      "@original",
    );
    const t = JSON.parse(r.find((x) => x.url.endsWith("/threads")).body);
    assert.equal(t.name, "ann: Help");
    assert.equal(t.type, 12);
    const m = JSON.parse(r.find((x) => x.url === "/channels/70/messages").body);
    assert.match(m.content, /<@1> needs help, <@&50>/);
    assert.deepEqual(m.allowed_mentions.roles, ["50"]);
  }),
  (async () => {
    await run(
      "daily.mjs",
      async ({ send, body }) => {
        assert.match(body(await send(2, cmd("daily"))).content, /100 coins. Now you have 100/);
        assert.match(body(await send(2, cmd("daily"))).content, /collect again <t:\d+:R>/);
        assert.match(body(await send(2, cmd("daily"), "2")).content, /Now you have 100/);
        assert.match(body(await send(2, cmd("rich"))).content, /1\. <@\d>: 100/);
      },
      { DATABASE: db },
    );
    await run(
      "daily.mjs",
      async ({ send, body }) => {
        assert.match(body(await send(2, cmd("daily"))).content, /collect again/);
      },
      { DATABASE: db },
    );
  })(),
]);
