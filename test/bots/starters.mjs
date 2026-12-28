// Makes bots with create-aypa and adds files with "aypa add", checks their types, and runs them.
import { spawn } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "../..");
const temp = mkdtempSync(join(tmpdir(), "aypa-"));
const tsc = join(root, "node_modules/typescript/bin/tsc");
// The package is published with this copy.
copyFileSync(join(root, "dist/prompts.js"), join(root, "create-aypa/prompts.js"));

function run(cwd, ...args) {
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, args, { cwd });
    let text = "";
    for (const output of [child.stdout, child.stderr]) output.on("data", (data) => (text += data));
    child.once("close", (code) => (code ? fail(new Error(`${args.join(" ")} failed:\n${text}`)) : done(text)));
  });
}

async function check(name, language, extras) {
  await run(temp, join(root, "create-aypa/index.js"), name, `--${language}`, "--extras", extras, "--manager", "yarn", "--no-install");
  const folder = join(temp, name);
  // Stands for installing the packages.
  mkdirSync(join(folder, "node_modules"));
  symlinkSync(root, join(folder, "node_modules/aypa"), "junction");
  for (const own of ["@types", "@snazzah"]) symlinkSync(join(root, "node_modules", own), join(folder, "node_modules", own), "junction");

  await run(folder, "--test", `test/*.test.${language}`);
  await run(import.meta.dirname, extras === "none" ? "basic.mjs" : "extras.mjs", folder, `src/bot.${language}`);

  // After that, because these files only print something.
  const cli = join(root, "dist/cli.js");
  const events = [...readFileSync(cli, "utf8").split("const EVENT_NAMES")[0].matchAll(/^ {4}(\w+): "/gm)].map(([, event]) => event);
  await run(folder, cli, "add", "command", "tag add", "--category", "fun");
  await run(folder, cli, "add", "button", "press me", "--category", "fun");
  await run(folder, cli, "add", "form", "feedback", "--category", "fun");
  await run(folder, cli, "add", "menu", "Who is this", "--on", "user", "--category", "fun");
  await run(folder, cli, "add", "menu", "Report", "--on", "message", "--category", "fun");
  for (const language of ["de", "es-419"]) await run(folder, cli, "add", "language", language);
  await checkAdded(folder, language);
  if (extras !== "none") await checkTickets(folder, language);
  if (extras === "none") await checkExtras(folder, language);
  await run(folder, cli, "add", "event", ...events.filter((event) => !["ready", "error", "memberAdd"].includes(event)));
  if (language === "ts") await run(folder, tsc);
  console.log(`ok ${name}, ${events.length} events`);
}

/** Uses what "aypa add" made. */
async function checkAdded(folder, ending) {
  writeFileSync(
    join(folder, `test/added.test.${ending}`),
    `import assert from "node:assert/strict";
import { after, test } from "node:test";
import { testBot } from "aypa/testing";
import client from "../src/client/client.${ending}";
import { texts } from "../src/languages/index.${ending}";

await client.load(new URL("../src/commands/fun", import.meta.url));
const bot = await testBot(client);
after(() => bot.close());

test("everything that was added", async () => {
  await bot.command("press me");
  assert.equal((await bot.click("Press me")).content, "It works!");
  const form = await bot.command("feedback");
  assert.equal((await bot.submit(form, { answer: "good" })).content, "You wrote: good");
  assert.match((await bot.command("Who is this", { target: bot.tester })).content, /^This is <@/);
  assert.match((await bot.command("Report", { target: await client.sendMessage(bot.channel.id, "x") })).content, /^This is from <@/);
  assert.deepEqual(texts.locales, ["en-US", "de", "es-419"]);
  assert.equal(texts("es-419", "hello", { name: "Anna" }), "Hello, Anna!");
});
`,
  );
  await run(folder, "--test", `test/added.test.${ending}`);
}

/** Adds the extras later, which leaves changed files alone. */
async function checkExtras(folder, ending) {
  const creator = join(root, "create-aypa/index.js");
  const command = join(folder, `src/commands/moderation/BanCommand.${ending}`);
  mkdirSync(join(folder, "src/commands/moderation"));
  writeFileSync(command, "export default () => {};\n");
  const output = await run(folder, creator, "--add", "moderation,tickets,welcome,music");
  // Follows the steps that it shows.
  const client = join(folder, `src/client/client.${ending}`);
  const text = readFileSync(client, "utf8").replace('"guilds"', '"guilds", "guildMembers", "guildVoiceStates"').replace("export default new Client", 'import { voice } from "aypa/voice";\nconst client = new Client');
  writeFileSync(client, `${text}export const audio = client.use(voice());\nexport default client;\n`);
  if (!output.includes("export const audio = client.use(voice());\n     export default client;")) throw new Error(output);
  if (!/BanCommand\.\w+ already exists/.test(output) || !output.includes('"guildMembers"')) throw new Error(output);
  if (readFileSync(command, "utf8") !== "export default () => {};\n") throw new Error("BanCommand was replaced");
  await run(folder, "--test", `test/*.test.${ending}`);
}

/** Opens, closes and reopens a ticket. */
async function checkTickets(folder, ending) {
  writeFileSync(
    join(folder, `test/tickets.test.${ending}`),
    `import assert from "node:assert/strict";
import { after, test } from "node:test";
import { testBot } from "aypa/testing";
import client from "../src/client/client.${ending}";

await client.load(new URL("../src/commands/tickets", import.meta.url));
const bot = await testBot(client);
after(() => bot.close());

test("tickets", async () => {
  const team = bot.addRole({ name: "Team" });
  const log = bot.addChannel({ name: "log" });
  const anna = bot.addMember({ name: "anna" });
  const threads = () => [...client.channels.values()].filter(({ parentId }) => parentId === bot.channel.id);
  const panel = (await bot.command("tickets", { by: bot.owner, options: { team, log } })).message;
  const form = await bot.click("Open a ticket", { by: anna, on: panel });
  assert.match((await bot.submit(form, { topic: "Help", problem: "It broke" }, { by: anna })).content, /^Your ticket is <#/);
  assert.deepEqual(threads().map(({ name }) => name), ["anna: Help"]);
  assert.match((await bot.click("Open a ticket", { by: anna, on: panel })).content, /already have a ticket/);
  await bot.click("Close", { by: bot.owner });
  assert.deepEqual(threads(), []);
  await bot.click("Open again", { by: anna });
  assert.deepEqual(threads().map(({ archived, locked }) => archived || locked), [false]);
  const lines = bot.messages.filter(({ channelId }) => channelId === log.id).map(({ content }) => content.replace(/<.*?>/g, "x"));
  assert.deepEqual(lines, ["x opened x.", "x closed x.", "x opened x again."]);
});
`,
  );
  await run(folder, "--test", `test/tickets.test.${ending}`);
}

await Promise.all([check("ts-basic", "ts", "none"), check("js-basic", "js", "none")]);
await Promise.all([check("ts-extras", "ts", "moderation,welcome,music,tickets"), check("js-extras", "js", "moderation,welcome,music,tickets")]);
