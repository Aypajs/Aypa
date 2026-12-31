// "aypa/storage", which saves settings, points and reminders in a file.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { Client } from "../dist/index.js";
import { closeStorage, later, storage, storageFile } from "../dist/storage/index.js";

const run = promisify(execFile);
const supported = process.getBuiltinModule("node:sqlite") !== undefined;
const folder = mkdtempSync(join(tmpdir(), "aypa-storage-"));
const at = (path) => JSON.stringify(new URL(`../dist/${path}`, import.meta.url).href);
after(() => {
  closeStorage();
  rmSync(folder, { recursive: true, force: true });
});
const when = (name, fn) => test(name, { skip: !supported && "this version of Node.js has no SQLite" }, fn);

if (supported) storageFile(join(folder, "new", "bot.sqlite"));

test("older versions of Node.js get a clear message", { skip: supported }, () => {
  assert.throws(() => storage("s", { a: 1 }).get("1"), /needs Node.js 22.13 or newer/);
});

when("defaults, changes and forgetting", () => {
  const settings = storage("settings", { channel: "", language: "en-US", list: [] });
  assert.equal(existsSync(join(folder, "new")), false, "nothing happens before it is used");
  assert.deepEqual(settings.get("1"), { channel: "", language: "en-US", list: [] });
  settings.get("1").list.push("x");
  assert.deepEqual(settings.get("1").list, [], "the defaults stay as they are");
  assert.equal(settings.has("1"), false);
  assert.deepEqual(settings.set("1", { channel: "c" }), { channel: "c", language: "en-US", list: [] });
  settings.set("1", { language: "de", list: ["a", { b: null }] });
  assert.deepEqual(settings.get("1"), { channel: "c", language: "de", list: ["a", { b: null }] });
  assert.equal(settings.set("1", { language: undefined }).language, "en-US");
  closeStorage();
  assert.equal(settings.get("1").channel, "c", "still there after opening it again");
  // A new version of the bot has more settings, and other defaults.
  assert.deepEqual(storage("settings", { channel: "", language: "fr", list: [], color: 1 }).get("1"), { channel: "c", language: "fr", list: ["a", { b: null }], color: 1 });
  assert.equal(storage("other", { channel: "" }).has("1"), false);
  assert.equal(settings.delete("1"), true);
  assert.equal(settings.delete("1"), false);
  settings.set("2", {});
  settings.clear();
  assert.equal(settings.has("2"), false);
});

when("people in servers, and the best of them", () => {
  const points = storage("points", { points: 0, name: "", 'odd "name': 1 });
  points.set(["1", "a"], { points: 5 });
  points.set(["1", "b"], { points: 20 });
  points.set(["1", "c"], { name: "x" });
  points.set(["10", "a"], { points: 99 });
  points.set("1", { points: 7 });
  const ids = (options) => points.list(options).map(({ ids }) => ids.join("/"));
  assert.deepEqual(ids({ within: "1", sortBy: "points" }), ["1/b", "1/a", "1/c"]);
  assert.deepEqual(ids({ within: "1", sortBy: "points", limit: 1 }), ["1/b"]);
  assert.deepEqual(ids({ sortBy: "points", limit: 2 }), ["10/a", "1/b"]);
  assert.deepEqual(ids().sort(), ["1", "1/a", "1/b", "1/c", "10/a"]);
  assert.equal(ids({ sortBy: 'odd "name' }).length, 5);
  assert.deepEqual(points.list({ within: "1" })[2].value, { points: 0, name: "x", 'odd "name': 1 });
  assert.equal(points.update(["1", "a"], ({ points }) => ({ points: points + 1 })).points, 6);
});

when("counting, and the place of someone", () => {
  const points = storage("counted", { points: 3, voice: 0, name: "", 'odd "name': 1 });
  assert.equal(points.count(), 0);
  points.set(["1", "a"], { points: 5, voice: 1 });
  points.set(["1", "b"], { points: 20 });
  points.set(["1", "c"], { name: "has the 3 points of the defaults" });
  points.set(["1", "d"], { points: -1.5, 'odd "name': 9 });
  points.set(["10", "a"], { points: 99 });
  points.set("1", { points: 7 });
  assert.equal(points.count(), 6);
  assert.equal(points.count({ within: "1" }), 4);
  assert.equal(points.count({ within: "2" }), 0);
  const place = (id) => points.count({ within: "1", above: { points: points.get(["1", id]).points } }) + 1;
  assert.deepEqual(["b", "a", "c", "d", "nobody"].map(place), [1, 2, 3, 4, 3]);
  assert.equal(points.count({ above: { points: 6 } }), 3);
  assert.equal(points.count({ above: { points: 4, voice: 0 } }), 1);
  assert.equal(points.count({ above: { points: undefined } }), 6);
  assert.equal(points.count({ above: { 'odd "name': 1 } }), 1);
  assert.throws(() => points.count({ above: { x: 1 } }), /has no "x"/);
  assert.throws(() => points.count({ above: { name: 1 } }), /compares numbers/);
  assert.throws(() => points.count({ above: { points: NaN } }), /compares numbers/);
  assert.throws(() => points.count({ within: "a:b" }), /without a colon/);
});

when("mistakes", () => {
  const points = storage("points2", { points: 0 });
  assert.throws(() => points.set("1", { point: 1 }), /has no "point"/);
  assert.throws(() => points.set("1", { points: new Date() }), /"points" cannot be saved/);
  assert.throws(() => points.set("1", { points: { a: [NaN] } }), /"points.a\[0\]" cannot/);
  assert.throws(() => points.set("1", { points: 1n }), /cannot be saved/);
  assert.throws(() => points.get(undefined), /saved for an ID/);
  assert.throws(() => points.get([]), /saved for an ID/);
  assert.throws(() => points.get("a:b"), /without a colon/);
  assert.throws(() => points.list({ sortBy: "x" }), /has no "x"/);
  assert.throws(() => points.update("1", async () => ({ points: 1 })), /right away/);
  assert.throws(() => points.update("1", () => { throw new Error("oops"); }), /oops/);
  assert.equal(points.has("1"), false);
  // One change in another.
  const other = storage("other2", { n: 0 });
  points.update("1", () => ({ points: other.set("1", { n: 3 }).n }));
  assert.equal(points.get("1").points, 3);
  assert.throws(() => storage("d", { at: new Date() }), /cannot be saved/);
  assert.throws(() => storageFile("x"), /already open/);
});

when("several processes at once lose nothing, and there is no warning", async () => {
  const file = join(folder, "shared.sqlite");
  const code = `import { storage, storageFile } from ${at("storage/index.js")};
    storageFile(${JSON.stringify(file)});
    const points = storage("points", { points: 0 });
    for (let i = 0; i < 300; i++) points.update("1", ({ points }) => ({ points: points + 1 }));
    console.log(points.get("1").points);`;
  const results = await Promise.all([1, 2, 3].map(() => run(process.execPath, ["--input-type=module", "-e", code])));
  assert.ok(results.some(({ stdout }) => stdout.trim() === "900"));
  assert.deepEqual(results.map(({ stderr }) => stderr), ["", "", ""]);
});

when("something that happens once, later", async () => {
  const client = new Client("x", { intents: [] });
  const errors = [];
  client.on("error", (error) => errors.push(error.message));
  const seen = [];
  const reminder = later({
    name: "reminder",
    run(bot, data, entry) {
      seen.push([bot === client, data, entry.due instanceof Date]);
      if (data.text === "bad") throw new Error("oops");
    },
  });
  reminder(client);
  const first = reminder.in({ hours: 1 }, { text: "a" });
  reminder.at(new Date(Date.now() - 1000), { text: "late" });
  assert.deepEqual(reminder.list().map(({ data }) => data.text), ["late", "a"]);
  assert.ok(Math.abs(first.due - Date.now() - 3_600_000) < 2000);
  assert.equal(reminder.cancel(first.id), true);
  assert.equal(reminder.cancel(first.id), false);
  reminder.in({ days: 400 }, { text: "bad" });
  await client.runTask("reminder");
  assert.deepEqual(seen, [[true, { text: "late" }, true], [true, { text: "bad" }, true]]);
  assert.deepEqual(errors, ["oops"]);
  assert.deepEqual(reminder.list(), []);
  assert.throws(() => reminder.at(new Date(NaN), {}), /valid date/);
  assert.throws(() => reminder.in({ minutes: 1 }, { user: new Map() }), /"data.user" cannot be saved/);
});

when("a reload does not start something again, and nothing is lost if saving fails", async () => {
  const client = new Client("x", { intents: [] });
  client.on("error", assert.fail);
  let finish, runs = 0;
  const make = () => later({ name: "slow", run: () => new Promise((resolve) => ((finish = resolve), runs++)) });
  const old = make();
  old(client);
  old.in({ seconds: 0 }, 1);
  const first = client.runTask("slow");
  const other = new Client("x", { intents: [] });
  const reloaded = make();
  reloaded(other);
  await other.runTask("slow");
  assert.equal(runs, 1);
  finish();
  await first;
  assert.equal(reloaded.list().length, 0);

  // Another program holds the file for longer than Aypa waits.
  const { DatabaseSync } = process.getBuiltinModule("node:sqlite");
  reloaded.in({ seconds: 0 }, 2);
  const blocker = new DatabaseSync(join(folder, "new", "bot.sqlite"));
  blocker.exec("BEGIN IMMEDIATE");
  await assert.rejects(client.runTask("slow"), /locked/);
  blocker.exec("COMMIT");
  blocker.close();
  assert.equal(runs, 1);
  assert.equal(reloaded.list().length, 1);
  reloaded.cancel(reloaded.list()[0].id);
});

when("reminders survive a restart, run when they are due, and do not end the bot again and again", async () => {
  const file = join(folder, "later.sqlite");
  const bot = join(folder, "bot.mjs");
  writeFileSync(
    bot,
    `import { Client } from ${at("index.js")};
    import { later, storageFile } from ${at("storage/index.js")};
    storageFile(${JSON.stringify(file)});
    const [action] = process.argv.slice(2);
    const client = new Client("x", { publicKey: "a".repeat(64) });
    client.on("error", (error) => console.log("error", error.message));
    const reminder = later({ name: "r", run: (_, text) => { console.log("ran", text); if (text === "crash") process.exit(1); } });
    reminder(client);
    if (action === "add") {
      reminder.in({ seconds: 0 }, "crash");
      reminder.in({ seconds: 60 }, "future");
      process.exit();
    }
    await client.listen(0);
    setTimeout(() => { client.close(); console.log("left", reminder.list().length); process.exit(); }, 1500);`,
  );
  const start = (action) => run(process.execPath, [bot, action]).catch((error) => error).then(({ stdout }) => stdout.trim().split("\n"));
  await start("add");
  for (let i = 0; i < 3; i++) assert.deepEqual(await start("run"), ["ran crash"]);
  assert.deepEqual(await start("run"), ['error "r" was started 3 times without coming to an end, so Aypa leaves it out', "left 1"]);
});

when("tests never touch the real file", async () => {
  const code = `import ${at("testing/index.js")};
    import { storage, storageFile } from ${at("storage/index.js")};
    import { existsSync } from "node:fs";
    storageFile(${JSON.stringify(join(folder, "real.sqlite"))});
    storage("s", { a: 1 }).set("1", { a: 2 });
    console.log(existsSync(${JSON.stringify(join(folder, "real.sqlite"))}), storage("s", { a: 1 }).get("1").a);`;
  assert.equal((await run(process.execPath, ["--input-type=module", "-e", code])).stdout.trim(), "false 2");
});
