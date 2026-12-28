// "aypa doctor" looks at a bot without letting it go online.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fake } from "./fake.js";

const aypa = new URL("../dist/index.js", import.meta.url).href;
const cli = join(import.meta.dirname, "../dist/cli.js");
const HOME = { id: "900", name: "Home", permissions: "8" };

/** Runs it on a bot. `discord` is what the imitation of Discord answers. */
async function doctor(t, code, discord = {}, { token = "secret-token", files = {} } = {}) {
  const folder = mkdtempSync(join(tmpdir(), "aypa-doctor-"));
  const answers = { "/applications/@me": { id: "77", name: "Tester", flags: 0 }, "/users/@me/guilds": [HOME], ...discord };
  const s = await fake((request, send) => {
    const answer = answers[request.url.split("?")[0]] ?? [];
    if (answer.status) return send(answer.status, { message: "no", code: 0 });
    send(200, answer);
  }, { remaining: discord.remaining });
  t.after(() => {
    s.close();
    rmSync(folder, { recursive: true, force: true });
  });
  for (const [name, text] of Object.entries({ "bot.mjs": code, ".env": token && `BOT_TOKEN=${token}\n`, ...files })) {
    writeFileSync(join(folder, name), text.replaceAll('"aypa"', JSON.stringify(aypa)).replaceAll('"aypa/processes"', JSON.stringify(aypa.replace("index.js", "processes/index.js"))));
  }
  const hook = `const f=fetch;globalThis.fetch=(u,o)=>f(String(u).replace("https://discord.com/api/v10",${JSON.stringify(s.base)}),o)`;
  const { BOT_TOKEN: _, ...env } = process.env;
  const child = spawn(process.execPath, [cli, "doctor", "bot.mjs"], { cwd: folder, env: { ...env, NODE_OPTIONS: `--import data:text/javascript;base64,${btoa(hook)}`, NO_COLOR: "1" } });
  let output = "";
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (data) => (output += data));
  const exitCode = await new Promise((done) => child.once("close", done));
  // Nothing was changed, the bot was never online, and the token stays secret.
  assert.deepEqual(s.requests.filter(({ method }) => method !== "GET"), []);
  assert.equal(s.conns.length, 0);
  assert.doesNotMatch(output, /secret-token/);
  return { output, exitCode };
}

const bot = (intents, rest = "") => `import { Client } from "aypa";
const client = new Client(process.env.BOT_TOKEN, { intents: ${JSON.stringify(intents)} });
${rest}
await client.connect();
console.log("must not happen");`;
const PING = `client.command({ name: "ping", description: "d", botPermissions: ["SendMessages", "BanMembers"], run() {} });
await client.syncCommands();`;
const ping = { id: "1", type: 1, name: "ping", description: "d", contexts: [0, 1], integration_types: [0] };

test("a healthy bot", async (t) => {
  const { output, exitCode } = await doctor(t, bot(["guilds", "guildMembers"], PING), {
    "/applications/@me": { id: "77", name: "Tester", flags: 1 << 15 },
    "/applications/77/commands": [ping],
  });
  assert.equal(exitCode, 0);
  assert.match(output, /✔ Node\.js .*\n✔ The token belongs to Tester\n✔ The intents are right\n✔ The bot is in "Home", with .*\n✔ The commands on Discord are up to date\n\nNothing stops/);
});

test("intents, permissions, commands and the web address", async (t) => {
  const { output, exitCode } = await doctor(t, bot(["guilds", "messageContent"], `${PING}\nclient.on("banAdd", () => {});`), {
    "/applications/@me": { id: "77", name: "Tester", interactions_endpoint_url: "https://a.b/" },
    "/users/@me/guilds": [HOME, { id: "901", name: "Other", permissions: "2048" }],
    remaining: 3,
  });
  assert.equal(exitCode, 1);
  for (const expected of [
    /✖ Discord sends commands and clicks to https:\/\/a\.b\//,
    /✖ The bot asks for the "messageContent" intent, which is turned off\n  → Turn on the Message Content Intent/,
    /✖ The bot listens to "banAdd".*\n  → Add "guildModeration"/,
    /! The bot can only connect 3 more times/,
    /✖ In "Other", the bot may not: Ban Members\n.*client_id=77&scope=bot\+applications\.commands&permissions=2052/,
    /! Discord does not know these commands: ping/,
    /4 problems to fix/,
  ]) assert.match(output, expected);
  assert.doesNotMatch(output, /In "Home"/);
});

test("commands in one server, twice, or older", async (t) => {
  const code = bot(["guilds"], PING);
  const [one, twice, older] = await Promise.all([
    doctor(t, code, { "/applications/77/guilds/900/commands": [ping] }),
    doctor(t, code, { "/applications/77/commands": [ping], "/applications/77/guilds/900/commands": [ping] }),
    doctor(t, code, { "/applications/77/commands": [{ ...ping, description: "old" }], "/applications/77/guilds/900/commands": { status: 403 }, "/users/@me/guilds": [HOME] }),
  ]);
  assert.match(one.output, /✔ The commands on Discord are up to date in "Home"/);
  assert.match(twice.output, /! In "Home", commands show up twice/);
  assert.match(older.output, /! The commands on Discord are older/);
  assert.deepEqual([one, twice, older].map(({ exitCode }) => exitCode), [0, 0, 0]);
});

test("bots that do not get far", async (t) => {
  const [noToken, wrongToken, broken, syntax, silent] = await Promise.all([
    doctor(t, bot(["guilds"]), {}, { token: "" }),
    doctor(t, bot(["guilds"]), { "/applications/@me": { status: 401 } }),
    doctor(t, bot(["guilds"], "null.x;")),
    doctor(t, bot(["guilds"], 'await import("./nothing.mjs");')),
    doctor(t, "export {};"),
  ]);
  assert.match(noToken.output, /✖ The bot has no token\n  → .*\.env/);
  assert.match(wrongToken.output, /✖ Discord does not accept the bot token\n  → Press "Reset Token"/);
  assert.match(broken.output, /✖ The bot has an error before it connects: Cannot read properties of null.*\n  → Look at .*bot\.mjs:3:/);
  assert.match(syntax.output, /✖ The bot has an error before it connects: Cannot find module/);
  assert.match(silent.output, /✖ The bot ended before it connected\n  → Call client\.connect\(\)/);
  for (const { exitCode } of [noToken, wrongToken, broken, syntax, silent]) assert.equal(exitCode, 1);
});

test("bots with a web server or several processes, and in no server", async (t) => {
  const [web, processes] = await Promise.all([
    doctor(t, `import { Client } from "aypa";
const client = new Client(process.env.BOT_TOKEN, { publicKey: "${"ab".repeat(32)}" });
await client.listen(0);`),
    doctor(t, `import { startProcesses } from "aypa/processes";
await startProcesses(new URL("./real.mjs", import.meta.url));`, { "/users/@me/guilds": [] }, { files: { "real.mjs": bot(["guilds"]) } }),
  ]);
  assert.match(web.output, /✖ Discord does not know the web address of the bot/);
  assert.match(processes.output, /! The bot is in no server\n  → Invite it: https:\/\/discord\.com\/oauth2\/authorize\?client_id=77/);
  assert.match(processes.output, /! The bot has no commands/);
  assert.equal(processes.exitCode, 0);
});
