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
  await run(folder, cli, "add", "task", "Daily Question");
  await run(folder, cli, "add", "menu", "Who is this", "--on", "user", "--category", "fun");
  await run(folder, cli, "add", "menu", "Report", "--on", "message", "--category", "fun");
  for (const language of ["de", "es-419"]) await run(folder, cli, "add", "language", language);
  await checkAdded(folder, language);
  if (extras !== "none") await checkTickets(folder, language);
  if (extras !== "none") await checkSaving(folder, language);
  if (extras !== "none") await checkCommunity(folder, language);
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

await client.load(new URL("../src/commands/fun", import.meta.url), new URL("../src/tasks", import.meta.url));
const bot = await testBot(client);
after(() => bot.close());

test("everything that was added", async () => {
  await bot.task("daily-question");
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
  const output = await run(folder, creator, "--add", "moderation,tickets,welcome,music,reminders,levels,roles,giveaways,logs");
  // Follows the steps that it shows.
  const client = join(folder, `src/client/client.${ending}`);
  const text = readFileSync(client, "utf8").replace('"guilds"', '"guilds", "guildMembers", "guildVoiceStates", "guildMessages", "guildModeration", "messageContent"').replace("],\n", "],\n  cache: { messages: 100 },\n").replace("export default new Client", 'import { voice } from "aypa/voice";\nconst client = new Client');
  writeFileSync(client, `${text}export const audio = client.use(voice());\nexport default client;\n`);
  if (!output.includes("export const audio = client.use(voice());\n     export default client;")) throw new Error(output);
  if (!/BanCommand\.\w+ already exists/.test(output) || !output.includes('"guildMembers"') || !output.includes("cache: { messages: 100 }")) throw new Error(output);
  if (readFileSync(command, "utf8") !== "export default () => {};\n") throw new Error("BanCommand was replaced");
  // New bots have all that is needed for saving, and older ones hear what to do.
  if (/\.gitignore|aypa@/.test(output)) throw new Error(output);
  writeFileSync(join(folder, ".gitignore"), ".env\n");
  if (!(await run(folder, creator, "--add", "levels")).includes('Add "/data" to the .gitignore file')) throw new Error("no note about .gitignore");
  await run(folder, "--test", `test/*.test.${ending}`);
}

/** Uses the reminders and levels. */
async function checkSaving(folder, ending) {
  writeFileSync(
    join(folder, `test/saving.test.${ending}`),
    `import assert from "node:assert/strict";
import { after, test } from "node:test";
import { testBot } from "aypa/testing";
import client from "../src/client/client.${ending}";
import { levels } from "../src/utils/levels.${ending}";

await client.load(new URL("../src/commands", import.meta.url), new URL("../src/events", import.meta.url));
const bot = await testBot(client);
after(() => bot.close());

test("reminders", async () => {
  const anna = bot.addMember({ name: "anna" });
  assert.equal((await bot.command("reminders")).content, "You have no reminders.");
  for (const text of ["tea", "@everyone cake"]) {
    const reply = await bot.command("remind", { options: { in: 5, unit: "minutes", text } });
    assert.match(reply.content ?? "", /^I will remind you <t:[0-9]+:R>/);
    assert.ok(reply.ephemeral);
  }
  assert.equal((await bot.command("reminders", { by: anna })).content, "You have no reminders.");
  const list = await bot.command("reminders");
  assert.match(list.content ?? "", /: tea\\n.*: @everyone cake$/);
  const [menu] = list.menus;
  await bot.select("reminders:remove", [menu!.options[0]!], { on: list });
  const before = bot.messages.length;
  await bot.task("reminder");
  assert.deepEqual(bot.messages.slice(before).map(({ content }) => content), [\`<@\${bot.tester.id}> Reminder: @everyone cake\`]);
  assert.equal((await bot.command("reminders")).content, "You have no reminders.");
});

test("levels", async () => {
  assert.equal((await bot.command("leaderboard")).content, "Nobody has any points yet.");
  const id = [bot.guildId, bot.tester.id];
  const before = bot.messages.length;
  await bot.message("one");
  await bot.message("too fast");
  assert.equal(levels.get(id).points, 20);
  levels.set(id, { points: 390, lastAt: 0 });
  await bot.message("two");
  assert.deepEqual(bot.messages.slice(before).map(({ content }) => content), [\`<@\${bot.tester.id}> is now level 2!\`]);
  assert.match((await bot.command("rank")).content ?? "", /is level 2 with 410 points. The next level needs 900/);
  assert.equal((await bot.command("leaderboard")).content, \`1. <@\${bot.tester.id}> level 2, 410 points\`);
});
`.replaceAll("!.", ending === "ts" ? "!." : ".").replaceAll("]!", ending === "ts" ? "]!" : "]"),
  );
  await run(folder, "--test", `test/saving.test.${ending}`);
}

/** Uses the roles, giveaways and logs. */
async function checkCommunity(folder, ending) {
  copyFileSync(join(import.meta.dirname, "community.mjs"), join(folder, "test/community.test.mjs"));
  await run(folder, "--test", "test/community.test.mjs");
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
  // Says that nothing is saved without a log channel.
  await bot.command("tickets", { by: bot.owner, options: { team } });
  assert.match(bot.requests.at(-1)!.body.content, /are not saved/);
  const panel = (await bot.command("tickets", { by: bot.owner, options: { team, log } })).message;
  assert.doesNotMatch(bot.requests.at(-1)!.body.content ?? "", /are not saved/);
  const form = await bot.click("Open a ticket", { by: anna, on: panel });
  assert.match((await bot.submit(form, { topic: "Help", problem: "It broke" }, { by: anna })).content, /^Your ticket is <#/);
  assert.deepEqual(threads().map(({ name }) => name), ["anna: Help"]);
  assert.match((await bot.click("Open a ticket", { by: anna, on: panel })).content, /already have a ticket/);
  const [ticket] = threads();
  // Someone was added to the thread, which is a message without a text.
  bot.answer("GET", "/channels/*/messages", () => [{ ...bot.messages[0]!.raw, id: "9", type: 1, author: { ...anna.user.raw }, content: "" }, bot.messages.find(({ channelId }) => channelId === ticket!.id)!.raw]);
  await bot.click("Close", { by: bot.owner });
  assert.deepEqual(threads(), []);
  const copy = bot.messages.find(({ content }) => content.includes("closed")&& content.startsWith("<@") && content.includes("<#"))?.files[0];
  assert.equal(copy?.name, "anna-Help.txt");
  assert.doesNotMatch(String(copy?.data), /are missing|no text/);
  assert.match(String(copy?.data), /^anna: Help \\(times are in UTC\\)\\n\\n\\[.*\\] test-bot: .* needs help.*\\n>>> It broke/s);
  await bot.click("Open again", { by: anna });
  assert.deepEqual(threads().map(({ archived, locked }) => archived || locked), [false]);
  const lines = bot.messages.filter(({ channelId }) => channelId === log.id).map(({ content }) => content.replace(/<.*?>/g, "x"));
  assert.deepEqual(lines, ["x opened x.", "x closed x.", "x opened x again."]);
});
`.replaceAll(/([\])\w])!(?=[.)])/g, ending === "ts" ? "$1!" : "$1"),
  );
  await run(folder, "--test", `test/tickets.test.${ending}`);
}

const ALL = "moderation,welcome,music,tickets,reminders,levels,roles,giveaways,logs";
// "node test/bots/starters.mjs none" or "all" only makes these bots.
const [only] = process.argv.slice(2);
if (only !== "all") await Promise.all([check("ts-basic", "ts", "none"), check("js-basic", "js", "none")]);
if (only !== "none") await Promise.all([check("ts-extras", "ts", ALL), check("js-extras", "js", ALL)]);
