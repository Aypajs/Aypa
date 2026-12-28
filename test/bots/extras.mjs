// The same for a bot with all extras: node test/bots/extras.mjs <folder> <file>
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fake, until } from "../fake.js";
const [folder, file] = process.argv.slice(2);
const G = "900",
  BOT = "80351110224678912",
  now = String(BigInt(Date.now() - 14200704e5) << 22n);
const role = (id, position) => ({ id, name: "r" + id, position, permissions: "0", color: 0, colors: {} }),
  mem = (id, roles = []) => ({
    user: { id, username: "u" + id, discriminator: "0" },
    roles,
    joined_at: null,
    nick: null,
  }),
  msg = (id) => ({ id, channel_id: "8", content: "", author: { id: "5", username: "u" }, embeds: [], attachments: [] });
const s = await fake(
  (q, send) =>
    q.url === "/applications/@me"
      ? send(200, { id: "77" })
      : q.url.includes("/commands")
        ? send(200, [])
        : q.method === "GET" && q.url.includes("/messages")
          ? send(200, [msg(now), msg("100"), msg(String(BigInt(now) - 1n))])
          : q.url.includes("/webhooks/") || q.url.endsWith("/messages")
            ? send(200, msg("5"))
            : q.method === "PATCH"
              ? send(200, mem("2"))
              : send(204),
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
          system_channel_id: "8",
          features: [],
          emojis: [],
          stickers: [],
          roles: [role(G, 0), role("50", 5), role("51", 6)],
          member_count: 1,
          members: [],
          presences: [],
          voice_states: [],
          stage_instances: [],
          guild_scheduled_events: [],
          channels: [{ id: "8", type: 0, name: "t" }],
          threads: [],
        },
        2,
        "GUILD_CREATE",
      );
    },
  },
);
const hook = `data:text/javascript,const f=fetch;globalThis.fetch=(u,o)=>f(String(u).replace("https://discord.com/api/v10",${JSON.stringify(s.base)}),o)`;
const p = spawn(process.execPath, ["--import", hook, file], { cwd: folder, env: { ...process.env, BOT_TOKEN: "t" } });
let out = "";
for (const o of [p.stdout, p.stderr])
  o.on("data", (d) => {
    out += d;
  });
const tick = setTimeout(() => {
  console.log("TIMEOUT", out);
  process.exit(1);
}, 25000);
try {
  await until(() => out.includes("is online") || p.exitCode !== null);
  assert.match(out, /is online/);
  await until(() => s.requests.some((r) => r.method === "PUT"));
  const cmds = JSON.parse(s.requests.find((r) => r.method === "PUT").body);
  assert.deepEqual(cmds.map((c) => c.name).sort(), [
    "ban",
    "clear",
    "giveaway",
    "help",
    "kick",
    "leaderboard",
    "logs",
    "pause",
    "ping",
    "play",
    "queue",
    "rank",
    "remind",
    "reminders",
    "roles",
    "roll",
    "skip",
    "stop",
    "tickets",
    "timeout",
  ]);
  let n = 3;
  const user = async (
    name,
    { by = "1", target = "2", roles = ["50"], perms = "8", options = [], url = "/callback" } = {},
  ) => {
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
          app_permissions: perms,
          channel: { id: "8", type: 0 },
          member: { ...mem(by, by === "3" ? ["50"] : []), permissions: "0" },
          locale: "en-US",
          data: {
            id: "1",
            type: 1,
            name,
            options: ["ban", "kick", "timeout"].includes(name)
              ? [{ name: "member", type: 6, value: target }, ...options]
              : options,
            resolved: {
              users: { 2: mem("2").user },
              members: { 2: { ...mem("2", roles), user: undefined } },
              attachments: { 7: { id: "7", filename: "a.mp3", size: 1, url: "http://127.0.0.1:1/a.mp3" } },
            },
          },
        },
        n++,
        "INTERACTION_CREATE",
      );
    await until(() => s.requests.slice(k).some((r) => r.url.includes(url)));
    const r = s.requests.slice(k);
    const b = JSON.parse(r.findLast((x) => x.url.includes(url)).body);
    return { text: b.data?.content ?? b.content, r };
  };
  const help = (await user("help")).text;
  assert.match(help, /### General\n`\/help` Show/);
  assert.match(help, /### Music/);
  assert.match(help, /### Moderation/);
  let x = await user("ban");
  assert.equal(x.text, "<@2> was banned.");
  assert.ok(x.r.some((r) => r.method === "PUT" && r.url.includes("/bans/2")));
  assert.match((await user("ban", { by: "3", roles: ["51"] })).text, /highest role/);
  assert.match((await user("ban", { perms: "0" })).text, /Ban Members/);
  assert.equal((await user("kick")).text, "<@2> was kicked.");
  assert.equal(
    (await user("timeout", { options: [{ name: "minutes", type: 4, value: 5 }] })).text,
    "<@2> has a timeout of 5 minutes.",
  );
  x = await user("clear", { options: [{ name: "count", type: 4, value: 3 }], url: "@original" });
  assert.equal(x.text, "Deleted 2 messages.");
  assert.equal(JSON.parse(x.r.find((r) => r.url.includes("bulk")).body).messages.length, 2);
  assert.match(
    (await user("play", { options: [{ name: "file", type: 11, value: "7" }] })).text,
    /Join a voice channel/,
  );
  for (const c of ["skip", "stop", "pause", "queue"]) assert.match((await user(c)).text, /Nothing is playing/);
  // The bot looks for reminders every second, and this one has just passed.
  assert.ok(existsSync(join(folder, "data/storage.sqlite")));
  assert.equal((await user("rank")).text, "<@1> is level 0 with 0 points. The next level needs 100.");
  s.conns.at(-1).send(0, { ...mem("9"), guild_id: G }, n++, "GUILD_MEMBER_ADD");
  await until(() =>
    s.requests.some((r) => r.url === "/channels/8/messages" && r.method === "POST" && r.body.includes("Welcome <@9>!")),
  );
  console.log("ok", folder.split(/[\\/]/).at(-1), out.trim());
} catch (e) {
  console.log("FAILED", e.message, out);
  process.exitCode = 1;
} finally {
  clearTimeout(tick);
  p.kill();
  s.close();
}
