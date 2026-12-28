// client.reload() and "aypa dev", with bots in folders of their own.
import test from "node:test";
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import module from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { until } from "./fake.js";

const dist = pathToFileURL(resolve("dist")).href;
const skip = module.registerHooks ? false : "needs Node.js 22.15";
const command = (name, reply, imports = "") =>
  `import { command } from "${dist}/index.js";\n${imports}\nexport default command({ name: "${name}", description: "d", run: (i) => i.reply(${reply}) });\n`;
const task = (name, every, text) =>
  `import { task } from "${dist}/index.js"; export default task({ name: "${name}", every: ${every}, run: () => log.push(${text}) });`;
const FILES = {
  "package.json": '{ "type": "module" }',
  "bot.js": readFileSync("test/fixtures/reload/bot.js", "utf8").replace("AYPA", dist),
  "client.js": `import { Client } from "${dist}/index.js"; export const made = Math.random(); export default new Client(undefined, { intents: ["guilds", "guildMessageTyping"] });`,
  "utils/deep.js": 'export const word = "one";',
  "utils/text.js": 'import { word } from "./deep.js"; export const text = `text ${word}`;',
  "commands/a.js": command("a", "text", 'import { text } from "../utils/text.js"; import "../client.js";'),
  "commands/b.js": command("b", '"b1"'),
  "commands/c.js": command("c", '"c1"'),
  "events/typing.js": `import { event } from "${dist}/index.js"; export default [event({ name: "typingStart", run() {} }), event({ name: "typingStart", once: true, run() {} })];`,
};

function folder(t, files = FILES) {
  const path = mkdtempSync(join(tmpdir(), "aypa-reload-"));
  let child;
  t.after(async () => {
    // Windows keeps the folder as long as something runs in it.
    if (child?.exitCode === null && child.kill()) await new Promise((done) => child.once("exit", done));
    await rm(path, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  });
  const run = (...args) => (child = fork(...args));
  const write = (name, text) => {
    mkdirSync(dirname(join(path, name)), { recursive: true });
    writeFileSync(join(path, name), text);
  };
  for (const [name, text] of Object.entries(files)) write(name, text);
  return { path, run, write, remove: (name) => rmSync(join(path, name)) };
}

async function start(t, files, args = ["--import", `${dist}/reload/index.js`]) {
  const { path, run, ...rest } = folder(t, files);
  const child = run(join(path, "bot.js"), { execArgv: args, silent: true });
  let output = "";
  child.stderr.on("data", (data) => (output += data));
  const answers = new Map();
  child.on("message", (answer) => answers.set(answer.id, answer));
  await until(() => answers.has(0) || child.exitCode !== null);
  assert.equal(child.exitCode, null, output);
  let last = 0;
  const call = async (name, ...args) => {
    const id = ++last;
    child.send({ id, name, args });
    await until(() => answers.has(id));
    const { value, error } = answers.get(id);
    if (error) throw new Error(error);
    return value;
  };
  const reload = async () => {
    const { files, restart } = await call("reload");
    return { files: files.map((file) => basename(file)), restart: restart.map((file) => basename(file)) };
  };
  return { ...rest, call, reload };
}

test("reload changed, new and removed files", { skip }, async (t) => {
  const bot = await start(t);
  assert.equal(await bot.call("use", "a"), "text one");
  assert.deepEqual(await bot.reload(), { files: [], restart: [] });

  // Through two files in between.
  bot.write("utils/deep.js", 'export const word = "three";');
  assert.deepEqual(await bot.reload(), { files: ["a.js"], restart: [] });
  assert.equal(await bot.call("use", "a"), "text three");
  assert.deepEqual(await bot.call("names"), ["a", "b", "c"]);
  assert.deepEqual(await bot.reload(), { files: [], restart: [] });

  bot.write("commands/d.js", command("d", '"d1"'));
  bot.remove("commands/b.js");
  assert.deepEqual(await bot.reload(), { files: ["d.js", "b.js"], restart: [] });
  assert.deepEqual(await bot.call("names"), ["a", "c", "d"]);

  // One with the same name comes back, and a second time.
  for (const text of ["b2", "b20"]) {
    bot.write("commands/b.js", command("b", `"${text}"`));
    assert.deepEqual((await bot.reload()).files, ["b.js"]);
    assert.equal(await bot.call("use", "b"), text);
  }

  assert.equal(await bot.call("listeners"), 2);
  bot.write("events/typing.js", `${FILES["events/typing.js"]}\n`);
  assert.deepEqual((await bot.reload()).files, ["typing.js"]);
  assert.equal(await bot.call("listeners"), 2);
});

test("a mistake changes nothing until it is repaired", { skip }, async (t) => {
  const bot = await start(t);
  // Together with a change that works.
  bot.write("commands/b.js", command("b", '"b two"'));
  for (const wrong of ["export default command({", 'import "./gone.js"; export default () => {};', "export default 5;", command("b", '"again"'), 'export default (client) => { client.on("typingStart", () => {}); throw new Error("no"); };']) {
    bot.write("commands/c.js", wrong);
    await assert.rejects(bot.reload(), /Could not load ".*c\.js"/);
    assert.equal(await bot.call("use", "c"), "c1");
    assert.equal(await bot.call("use", "b"), "b1");
    assert.equal(await bot.call("listeners"), 2);
  }
  bot.write("commands/c.js", command("c", "text", 'import { text } from "../utils/new.js";'));
  bot.write("utils/new.js", "export const text = ;");
  await assert.rejects(bot.reload(), /Could not load/);
  bot.write("utils/new.js", 'export const text = "new text";');
  assert.deepEqual((await bot.reload()).files, ["b.js", "c.js"]);
  assert.equal(await bot.call("use", "c"), "new text");
  assert.equal(await bot.call("use", "b"), "b two");
  bot.remove("utils/new.js");
  await assert.rejects(bot.reload(), /Could not load/);
  assert.equal(await bot.call("use", "c"), "new text");
});

test("tasks are swapped while they run, and the others keep their time", { skip }, async (t) => {
  const bot = await start(t, {
    ...FILES,
    // Tasks only start by themselves outside of tests, so this bot uses the web.
    "bot.js": `import { Client } from "${dist}/index.js";
      const log = [];
      globalThis.log = log;
      const client = new Client("x", { publicKey: "a".repeat(64) });
      client.on("error", (error) => log.push("error " + error.message));
      await client.load(new URL("./tasks", import.meta.url));
      await client.listen(0);
      const calls = {
        reload: () => client.reload(),
        log: () => log.splice(0),
        next: () => client.tasks.map(({ name, next }) => [name, next.getTime()]),
      };
      process.on("message", async ({ id, name }) => {
        try { process.send({ id, value: await calls[name]() }); } catch (error) { process.send({ id, error: error.message }); }
      });
      process.send({ id: 0 });`,
    "tasks/fast.js": task("fast", "{ seconds: 1 }", '"one"'),
    "tasks/far.js": task("far", "{ hours: 5 }", '"far"'),
    "tasks/late.js": task("late", "{ hours: 7 }", '"late"'),
  });
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  const times = Object.fromEntries(await bot.call("next"));
  await wait(1300);
  assert.deepEqual(await bot.call("log"), ["one"]);

  // Setting up the second file takes longer than a run is away, and the task is off the list in the meantime.
  bot.write("tasks/fast.js", task("fast", "{ seconds: 1 }", '"two"'));
  bot.write("tasks/far.js", `import { task } from "${dist}/index.js";
    export default [async () => void (await new Promise((done) => setTimeout(done, 1500))), task({ name: "far", every: { hours: 5 }, run: () => log.push("far 2") })];`);
  bot.write("tasks/late.js", task("late", "{ hours: 7 }", '"late 2"'));
  await bot.reload();
  await bot.call("log");
  await wait(1200);
  assert.ok((await bot.call("log")).every((line) => line === "two"));
  const now = Object.fromEntries(await bot.call("next"));
  assert.equal(now.far, times.far);
  assert.equal(now.late, times.late);

  bot.write("tasks/fast.js", `import { task } from "${dist}/index.js"; export default [task({ name: "fast", every: "never", run() {} })];`);
  await assert.rejects(bot.reload(), /cannot run every "never"/);
  await wait(1200);
  const after = await bot.call("log");
  assert.ok(after.length && after.every((line) => line === "two"), String(after));
});

test("the helpers of a removed command can still be reloaded", { skip }, async (t) => {
  const bot = await start(t, { ...FILES, "commands/z.js": command("z", "text", 'import { text } from "../utils/text.js";') });
  bot.remove("commands/z.js");
  assert.deepEqual(await bot.reload(), { files: ["z.js"], restart: [] });
  bot.write("utils/deep.js", 'export const word = "three";');
  assert.deepEqual(await bot.reload(), { files: ["a.js"], restart: [] });
  assert.equal(await bot.call("use", "a"), "text three");
});

test("a cooldown that became shorter", { skip }, async (t) => {
  const slow = (seconds) => command("slow", '"ok"').replace("description:", `cooldown: ${seconds}, description:`);
  const bot = await start(t, { ...FILES, "commands/slow.js": slow(60) });
  assert.equal(await bot.call("use", "slow"), "ok");
  assert.match(await bot.call("use", "slow"), /again/);
  bot.write("commands/slow.js", slow(0.05));
  await bot.reload();
  // The first person still has the long one, which comes before the others.
  assert.match(await bot.call("use", "slow"), /again/);
  for (let i = 0; i < 2; i++) {
    assert.equal(await bot.call("useAsAnna", "slow"), "ok");
    await new Promise((done) => setTimeout(done, 100));
  }
});

test("files are in use although Discord refused the commands", { skip }, async (t) => {
  const bot = await start(t);
  await bot.call("sync");
  await bot.call("refuse", true);
  bot.write("commands/b.js", command("new", '"new"'));
  const { files, syncError } = await bot.call("reload");
  assert.equal(files.length, 1);
  assert.match(syncError, /Missing Permissions/);
  assert.equal(await bot.call("use", "new"), "new");
  await bot.call("refuse", false);
  const before = await bot.call("published");
  assert.equal((await bot.call("reload")).syncError, undefined);
  assert.equal(await bot.call("published"), before + 1);
});

test("commands are synced again, but only where they were, and only if they look different", { skip }, async (t) => {
  const bot = await start(t);
  bot.write("commands/d.js", command("d", '"d"'));
  await bot.reload();
  assert.equal(await bot.call("published"), 0);
  await bot.call("sync");
  assert.equal(await bot.call("published"), 1);
  bot.write("commands/d.js", command("d", '"other"'));
  await bot.reload();
  assert.equal(await bot.call("published"), 1);
  bot.write("commands/d.js", command("e", '"other"'));
  await bot.reload();
  assert.equal(await bot.call("published"), 2);
});

test("TypeScript files", { skip: skip || (process.features.typescript ? false : "needs Node.js 22.18") }, async (t) => {
  const bot = await start(t, { ...FILES, "commands/t.ts": command("t", "text", 'import { text } from "../utils/typed.ts";'), "utils/typed.ts": 'export const text: string = "one";' });
  bot.write("utils/typed.ts", 'export const text: string = "three";');
  assert.deepEqual(await bot.reload(), { files: ["t.ts"], restart: [] });
  assert.equal(await bot.call("use", "t"), "three");
});

test("files that need a restart", { skip }, async (t) => {
  const bot = await start(t, { ...FILES, "client.js": `import "./utils/deep.js"; ${FILES["client.js"]}`, "commands/old.cjs": 'exports.default = () => {}; exports.__esModule = true;' });
  bot.write("client.js", `${FILES["client.js"]}\n`);
  bot.write("commands/b.js", command("b", '"b two"'));
  bot.write("commands/old.cjs", "module.exports = () => {}; // changed");
  // It is in use by the client, which would have the old one.
  bot.write("utils/deep.js", 'export const word = "three";');
  const result = await bot.reload();
  assert.deepEqual([result.files, result.restart.sort()], [["b.js"], ["client.js", "deep.js", "old.cjs"]]);
  assert.equal(await bot.call("use", "a"), "text one");
  assert.equal((await bot.reload()).restart.length, 3);
});

test("client.reload() without aypa/reload", async (t) => {
  const bot = await start(t, FILES, []);
  await assert.rejects(bot.reload(), /aypa dev/);
});

/** Runs "aypa dev" and collects what it prints. */
async function dev(t, files) {
  const { path, run, ...rest } = folder(t, files);
  const child = run(resolve("dist/cli.js"), ["dev", "bot.js"], { cwd: path, silent: true, env: { ...process.env, NO_COLOR: "1" } });
  let output = "";
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (data) => (output += data));
  /** Waits for a text that is newer than the last one that was found. */
  let from = 0;
  const see = async (text) => {
    await until(() => output.includes(text, from) || child.exitCode !== null, 15_000);
    assert.ok(output.includes(text, from), `"${text}" is missing in:\n${output.slice(from)}`);
    from = output.indexOf(text, from) + text.length;
  };
  return { ...rest, child, see, output: () => output };
}
const DEV_FILES = {
  "package.json": '{ "type": "module" }',
  ".env": "WORD=first",
  "bot.js": 'import client from "./client.js";\nawait client.load(new URL("./commands", import.meta.url));\nconsole.log("started", process.env.WORD);\nsetInterval(() => {}, 1000);\nprocess.once("SIGTERM", () => { console.log("cleaned up"); process.exit(); });',
  "client.js": `import { Client } from "${dist}/index.js";\nexport default new Client("x", { intents: ["guilds"] });`,
  "commands/a.js": command("a", '"a"', 'console.log("a is here");'),
};

test("aypa dev swaps files, and restarts if it has to", { skip }, async (t) => {
  const bot = await dev(t, DEV_FILES);
  await bot.see("started first");
  bot.write("commands/a.js", command("a", '"a"', 'console.log("a is new");'));
  await bot.see("a is new");
  await bot.see("Reloaded commands/a.js");
  bot.write("commands/new/b.js", command("b", '"b"'));
  await bot.see("Reloaded commands/new/b.js");
  bot.write("commands/a.js", "export default command({");
  await bot.see("Could not load");
  await bot.see("goes on with what it had before");
  assert.doesNotMatch(bot.output(), /Restarting|cleaned up/);

  bot.write("commands/a.js", command("a", '"a"'));
  await bot.see("Reloaded commands/a.js");
  bot.write("client.js", `${DEV_FILES["client.js"]}\n`);
  await bot.see("Restarting because of client.js");
  await bot.see("cleaned up");
  await bot.see("started first");
  bot.write(".env", "WORD=second");
  await bot.see("Restarting because of .env");
  await bot.see("started second");

  bot.write("bot.js", 'throw new Error("broken");');
  await bot.see("The bot stopped with code 1");
  bot.write("bot.js", DEV_FILES["bot.js"]);
  await bot.see("started second");
});

test("aypa dev ends together with the bot", { skip: skip || (process.platform === "win32" && "Windows has no signals") }, async (t) => {
  const bot = await dev(t, DEV_FILES);
  await bot.see("started first");
  bot.child.kill("SIGINT");
  await bot.see("cleaned up");
  await until(() => bot.child.exitCode !== null);
});

test("aypa dev starts one bot if something changes while the old one ends", { skip }, async (t) => {
  const bot = await dev(t, { ...DEV_FILES, "bot.js": DEV_FILES["bot.js"].replace('console.log("cleaned up"); process.exit();', 'console.log("ending"); setTimeout(() => process.exit(), 700);') });
  await bot.see("started first");
  bot.write("client.js", `${DEV_FILES["client.js"]}\n`);
  await bot.see("ending");
  bot.write("commands/a.js", command("a", '"a"', 'console.log("a is new");'));
  await bot.see("a is new");
  await bot.see("started first");
  await new Promise((done) => setTimeout(done, 1000));
  assert.equal(bot.output().split("started first").length - 1, 2);
});

test("aypa dev with a bot in several processes", { skip }, async (t) => {
  const bot = await dev(t, {
    "package.json": DEV_FILES["package.json"],
    "bot.js": `import { startProcesses } from "${dist}/processes/index.js";\nconsole.log("manager");\nprocess.once("SIGTERM", () => process.exit());\nawait startProcesses(new URL("./part.js", import.meta.url)).catch(() => {});\nsetInterval(() => {}, 1000);`,
    "part.js": 'console.log("part 1");',
  });
  await bot.see("part 1");
  bot.write("part.js", 'console.log("part 2");');
  await bot.see("Restarting because of part.js");
  await bot.see("part 2");
});
