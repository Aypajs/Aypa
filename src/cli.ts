#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { type ClientEvents, NEEDED_INTENTS } from "./client/events.js";
import { runDev } from "./dev.js";
import { runDoctor } from "./doctor/index.js";
import { AypaError } from "./errors.js";
import { LOCALES, OWN_TEXTS } from "./languages.js";
import { askText, choose, chooseMany, paint } from "./prompts.js";

/** The events, with the names for what they bring. The most used ones are first. */
const EVENTS: Record<keyof ClientEvents, string> = {
  ready: "",
  messageCreate: "message",
  messageUpdate: "message, old",
  messageDelete: "message",
  memberAdd: "member",
  memberUpdate: "member, old",
  memberRemove: "member",
  guildAdd: "guild",
  guildUpdate: "guild, old",
  guildRemove: "guild",
  guildUnavailable: "guild",
  guildAvailable: "guild",
  reactionAdd: "reaction",
  reactionRemove: "reaction",
  reactionsClear: "reactions",
  voiceChange: "change",
  voiceStatusUpdate: "change",
  voiceEffect: "effect",
  voiceStartUpdate: "change",
  interactionCreate: "interaction",
  commandRun: "run",
  banAdd: "ban",
  banRemove: "ban",
  channelCreate: "channel",
  channelUpdate: "channel, old",
  channelDelete: "channel",
  threadCreate: "thread",
  threadUpdate: "thread, old",
  threadDelete: "thread",
  threadMembersUpdate: "change",
  roleCreate: "role",
  roleUpdate: "role, old",
  roleDelete: "role",
  presenceUpdate: "presence, old",
  typingStart: "typing",
  pinsUpdate: "change",
  pollVoteAdd: "vote",
  pollVoteRemove: "vote",
  inviteCreate: "invite",
  inviteDelete: "invite",
  emojisUpdate: "change",
  stickersUpdate: "change",
  soundCreate: "sound",
  soundUpdate: "sound",
  soundDelete: "sound",
  stageStart: "stage",
  stageUpdate: "stage",
  stageEnd: "stage",
  scheduledEventCreate: "scheduledEvent",
  scheduledEventUpdate: "scheduledEvent",
  scheduledEventDelete: "scheduledEvent",
  scheduledEventUserAdd: "user",
  scheduledEventUserRemove: "user",
  auditLogEntry: "entry",
  autoModAction: "action",
  autoModRuleCreate: "rule",
  autoModRuleUpdate: "rule",
  autoModRuleDelete: "rule",
  integrationCreate: "integration",
  integrationUpdate: "integration",
  integrationDelete: "integration",
  webhooksUpdate: "change",
  commandPermissionsUpdate: "change",
  appAdd: "install",
  appRemove: "user",
  purchaseCreate: "purchase",
  purchaseUpdate: "purchase",
  purchaseDelete: "purchase",
  subscriptionCreate: "subscription",
  subscriptionUpdate: "subscription",
  subscriptionDelete: "subscription",
  error: "error",
  disconnect: "info",
  resume: "info",
  botUpdate: "user, old",
  raw: "packet",
};
const EVENT_NAMES = Object.keys(EVENTS) as (keyof ClientEvents)[];

/** The main language, unless the bot already has one. */
const MAIN = "en-US";

/** What create-aypa has. */
const EXTRAS = [
  { name: "moderation", hint: "/ban, /kick, /timeout and /clear" },
  { name: "welcome", hint: "Greets new members" },
  { name: "music", hint: "Plays audio files in voice channels" },
  { name: "tickets", hint: "Private threads between members and your team" },
  { name: "reminders", hint: "/remind, also after a restart" },
  { name: "levels", hint: "Points for writing messages, /rank and /leaderboard" },
  { name: "roles", hint: "Members pick their own roles with buttons or a menu" },
  { name: "giveaways", hint: "/giveaway, with winners drawn on time" },
  { name: "logs", hint: "Deleted and edited messages, joins, leaves and bans in a channel" },
];

const KINDS = [
  { name: "command", hint: "Starts with a slash" },
  { name: "event", hint: "Something that happens in Discord" },
  { name: "task", hint: "Something the bot does at certain times" },
  { name: "button", hint: "A command with a button" },
  { name: "form", hint: "A command that opens a form" },
  { name: "menu", hint: "A command for a right-click" },
  { name: "language", hint: "The texts of the bot in another language" },
  { name: "extra", hint: "Moderation, tickets, giveaways, logs and more" },
] as const;

const HELP = `Add something to a bot that was made with create-aypa.

  aypa                                      Choose from a menu
  aypa new                                  Make a new bot
  aypa dev [file]                           Run the bot, and swap files that you change
  aypa doctor [file]                        Find out why a bot does not work
  aypa add command [name] [--category x]    Add a command
  aypa add event [names...]                 Add one or more events
  aypa add task [name]                      Add something that happens at certain times
  aypa add button [name] [--category x]     Add a command with a button
  aypa add form [name] [--category x]       Add a command with a form
  aypa add menu [name] [--on user|message]  Add a right-click command
  aypa add language [code]                  Add a language, such as de
  aypa add extra [names...]                 Add ${EXTRAS.map(({ name }) => name).join(", ")}`;

interface Project {
  ending: "ts" | "js";
  manager: string;
}

try {
  await main();
} catch (error) {
  // parseArgs() has clear messages for wrong options.
  console.error(paint.bad(error instanceof Error ? error.message : String(error)));
  process.exitCode = 1;
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { category: { type: "string", short: "c" }, on: { type: "string" }, help: { type: "boolean", short: "h" } },
  });
  if (values.help) return console.log(HELP);
  let [action, kind, ...names] = positionals;
  action ??= await choose("What do you want to do?", [
    { name: "add", hint: "A command, an event and more for this bot" },
    { name: "doctor", hint: "Find out why the bot does not work" },
    { name: "new", hint: "Another bot" },
  ]);
  if (action === "new") return makeBot();
  if (action === "dev") return runDev(kind ?? `src/bot.${(await readProject()).ending}`);
  if (action === "doctor") return runDoctor(kind ?? `src/bot.${(await readProject()).ending}`);
  if (action !== "add") throw new AypaError(`There is no "${action}".\n\n${HELP}`);
  const project = await readProject();
  kind ??= await choose("What do you want to add?", KINDS);
  if (kind === "command") await makeCommand(project, names.join(" "), values.category);
  else if (kind === "event") await makeEvents(project, names);
  else if (kind === "task") await makeTask(project, names.join(" "));
  else if (kind === "button" || kind === "form") await makeAnswered(project, kind, names.join(" "), values.category);
  else if (kind === "menu") await makeMenu(project, names.join(" "), values.on, values.category);
  else if (kind === "language") await makeLanguage(project, names[0]);
  else if (kind === "extra") await addExtras(project, names);
  else throw new AypaError(`Aypa cannot add "${kind}". It can add ${KINDS.map(({ name }) => name).join(", ")}`);
}

async function readProject(): Promise<Project> {
  let text: string;
  try {
    text = await readFile("aypa.json", "utf8");
  } catch {
    throw new AypaError("There is no aypa.json here. Run this in the folder of a bot that was made with create-aypa");
  }
  let project: { language?: unknown; packageManager?: unknown } | null;
  try {
    project = JSON.parse(text) as typeof project;
  } catch {
    throw new AypaError("The file aypa.json is not valid JSON");
  }
  const language = project?.language;
  if (language !== "typescript" && language !== "javascript") {
    throw new AypaError('"language" in aypa.json has to be "typescript" or "javascript"');
  }
  return { ending: language === "typescript" ? "ts" : "js", manager: String(project?.packageManager) };
}

async function makeBot(): Promise<void> {
  const project = await readProject().catch(() => undefined);
  // Next to the bot that this was started in, not inside of it.
  runCreator(project, "", project ? resolve("..") : ".");
}

async function addExtras(project: Project, names: string[]): Promise<void> {
  if (!names.length) names = await chooseMany("Which extras?", EXTRAS, { required: true });
  const unknown = names.find((name) => !EXTRAS.some((extra) => extra.name === name));
  if (unknown !== undefined) throw new AypaError(`There is no extra "${unknown}". Choose from ${EXTRAS.map(({ name }) => name).join(", ")}`);
  runCreator(project, `--add ${names.join(",")}`, ".");
}

/** Runs create-aypa. Only with our own words, because this goes through a shell. */
function runCreator(project: Project | undefined, options: string, cwd: string): void {
  const lines: Record<string, string> = { yarn: "yarn create aypa", pnpm: "pnpm create aypa", bun: "bun create aypa" };
  const line = lines[project?.manager ?? ""] ?? `npm create aypa@latest${options && " --"}`;
  // On Windows, package managers only start through the shell.
  const { status } = spawnSync(`${line} ${options}`.trim(), { cwd, stdio: "inherit", shell: true });
  process.exitCode = status ?? 1;
}

async function makeCommand(project: Project, name: string, category: string | undefined): Promise<void> {
  name = name ? readName(name) : await askText("Name of the command, such as ban or tag add:", { read: readName });
  category = category === undefined ? await askCategory() : readCategory(category);
  await create(
    project,
    `commands/${category.replaceAll(" ", "-")}/${pascal(name)}Command`,
    `import { command } from "aypa";

export default command({
  name: "${name}",
  category: "${category}",
  description: "What it does",
  async run(interaction) {
    await interaction.reply("It works!");
  },
});
`,
  );
}

/** A command with a button or a form, because someone has to get there first. */
async function makeAnswered(project: Project, kind: "button" | "form", name: string, category: string | undefined): Promise<void> {
  name = name ? readName(name) : await askText(`Name of the command that ${kind === "button" ? "sends the button" : "opens the form"}, such as feedback:`, { read: readName });
  category = category === undefined ? await askCategory() : readCategory(category);
  const id = name.replaceAll(" ", "-");
  await create(
    project,
    `commands/${category.replaceAll(" ", "-")}/${pascal(name)}${pascal(kind)}`,
    kind === "button"
      ? `import { button, command, component, row } from "aypa";

export default [
  command({
    name: "${name}",
    category: "${category}",
    description: "What it does",
    async run(interaction) {
      await interaction.reply({
        content: "Press the button",
        components: [row(button({ id: "${id}", label: "Press me", style: "primary" }))],
      });
    },
  }),

  component("${id}", async (interaction) => {
    await interaction.reply({ content: "It works!", ephemeral: true });
  }),
];
`
      : `import { command, form } from "aypa";

export default [
  command({
    name: "${name}",
    category: "${category}",
    description: "What it does",
    async run(interaction) {
      await interaction.showForm({
        id: "${id}",
        title: "What do you think?",
        fields: {
          answer: { label: "Your answer", style: "paragraph" },
        },
      });
    },
  }),

  form("${id}", async (interaction) => {
    await interaction.reply({ content: \`You wrote: ${"${interaction.fields.answer}"}\`, ephemeral: true });
  }),
];
`,
  );
}

async function makeMenu(project: Project, name: string, on: string | undefined, category: string | undefined): Promise<void> {
  on ??= await choose("What do people right-click?", [
    { name: "user", hint: "A person" },
    { name: "message", hint: "A message" },
  ]);
  if (on !== "user" && on !== "message") throw new AypaError(`--on has to be user or message, not "${on}"`);
  name = name ? readMenuName(name) : await askText("Name in the menu, such as Report message:", { read: readMenuName });
  category = category === undefined ? await askCategory() : readCategory(category);
  await create(
    project,
    `commands/${category.replaceAll(" ", "-")}/${pascal(name)}Menu`,
    `import { command } from "aypa";

export default command({
  type: "${on}",
  name: "${name}",
  category: "${category}",
  async run(interaction, ${on}) {
    await interaction.reply({ content: \`${on === "user" ? "This is ${user}" : "This is from ${message.author}"}\`, ephemeral: true });
  },
});
`,
  );
}

/** Menus may have capital letters and spaces. The rest would not work as the name of a file. */
function readMenuName(answer: string): string {
  if (!/^(?=.{1,32}$)[\p{L}\p{N}][-_ \p{L}\p{N}]*$/u.test(answer)) {
    throw new AypaError(`"${answer}" cannot be the name in a menu. Use up to 32 letters, numbers, spaces, - and _`);
  }
  return answer;
}

function readName(answer: string): string {
  const name = answer.replace(/^\//, "").toLowerCase();
  if (!/^[-_\p{L}\p{N}]{1,32}( [-_\p{L}\p{N}]{1,32}){0,2}$/u.test(name)) {
    throw new AypaError(`"${name}" cannot be the name of a command. Use up to 32 letters, numbers, - and _, and spaces only for subcommands`);
  }
  return name;
}

async function askCategory(): Promise<string> {
  const other = "Another one";
  const existing = new Set(["general", ...(await foldersIn("src/commands"))]);
  const category = await choose("Category?", [...existing, other].map((name) => ({ name })));
  return category === other ? askText("Name of the category:", { read: readCategory }) : category;
}

function readCategory(answer: string): string {
  const category = answer.toLowerCase();
  // It becomes a folder, so nothing that leads somewhere else.
  if (!/^[\p{L}\p{N}][-_ \p{L}\p{N}]*$/u.test(category)) {
    throw new AypaError(`"${category}" cannot be the name of a category. Use letters, numbers and -`);
  }
  return category;
}

async function makeEvents(project: Project, names: string[]): Promise<void> {
  if (!names.length) {
    const choices = EVENT_NAMES.map((name) => ({ name, hint: NEEDED_INTENTS[name] ? `Needs ${NEEDED_INTENTS[name].join(" or ")}` : "" }));
    names = await chooseMany("Which events?", choices, { required: true });
  }
  const events = names.map((name) => {
    const event = EVENT_NAMES.find((event) => event === name);
    if (!event) throw new AypaError(`There is no event "${name}". See the list with: aypa add event`);
    return event;
  });
  for (const name of new Set(events)) {
    await create(
      project,
      `events/${pascal(name)}Event`,
      `import { event } from "aypa";

export default event({
  name: "${name}",
  async run(client${EVENTS[name] && `, ${EVENTS[name]}`}) {
    console.log("${name}");
  },
});
`,
    );
    const intents = NEEDED_INTENTS[name];
    if (intents) console.log(paint.note(`  Needs the ${intents.join(" or ")} intent in src/client/client.${project.ending}`));
  }
}

async function makeTask(project: Project, name: string): Promise<void> {
  name = name ? readTaskName(name) : await askText("Name of the task, such as daily-question:", { read: readTaskName });
  await create(
    project,
    `tasks/${pascal(name)}Task`,
    `import { task } from "aypa";

export default task({
  name: "${name}",
  every: "day",
  at: "09:00",
  async run(client) {
    console.log("${name}");
  },
});
`,
  );
  // Bots have no such folder in the beginning.
  await loadFolder(`src/bot.${project.ending}`, "./tasks", "./events");
  await loadFolder(`test/bot.test.${project.ending}`, "../src/tasks", "../src/events");
}

/** Makes a file of the bot load another folder, after one that it already loads. */
async function loadFolder(file: string, folder: string, after: string): Promise<void> {
  const text = await readFile(file, "utf8").catch(() => "");
  if (!text || text.includes(`"${folder}"`)) return;
  const url = (path: string) => `new URL("${path}", import.meta.url)`;
  const parts = text.split(url(after));
  if (parts.length === 2) {
    await writeFile(file, parts.join(`${url(after)}, ${url(folder)}`));
    console.log(`${paint.good("✔")} Changed ${paint.command(file)}, so that it loads the folder`);
  } else console.log(paint.note(`  Add ${url(folder)} to client.load() in ${file}`));
}

function readTaskName(answer: string): string {
  const name = answer.toLowerCase().replaceAll(" ", "-");
  if (!/^[-_\p{L}\p{N}]{1,50}$/u.test(name)) throw new AypaError(`"${answer}" cannot be the name of a task. Use up to 50 letters, numbers, - and _`);
  return name;
}

/** Copies the main language, for someone to translate. The first time, it also makes that one. */
async function makeLanguage(project: Project, code: string | undefined): Promise<void> {
  const { ending } = project;
  const typed = ending === "ts";
  const names = new Intl.DisplayNames("en", { type: "language" });
  code ??= await choose("Which language?", [...LOCALES].map((name) => ({ name, hint: names.of(name) ?? "" })));
  const locale = [...LOCALES].find((locale) => locale.toLowerCase() === code.toLowerCase());
  if (!locale) throw new AypaError(`Discord has no language "${code}". It has ${[...LOCALES].join(", ")}`);

  const indexFile = `src/languages/index.${ending}`;
  let index = await readFile(indexFile, "utf8").catch(() => undefined);
  const isFirst = index === undefined;
  if (index === undefined) {
    await create(project, `languages/${MAIN}`, `export default {\n  hello: "Hello, {name}!",\n}${typed ? " as const" : ""};\n`);
    index = `import { languages } from "aypa";
import ${variable(MAIN)} from "./${MAIN}.${ending}";

/** The bot's texts: texts(interaction, "hello", { name: "Anna" }) */
export const texts = languages("${MAIN}", {
  "${MAIN}": ${variable(MAIN)},
});
`;
    await create(project, "languages/index", index);
  }
  const main = /languages\(\s*"([^"]+)"/.exec(index)?.[1] ?? MAIN;
  if (!isFirst || locale !== main) {
    const original = await readFile(`src/languages/${main}.${ending}`, "utf8").catch(() => "");
    // Without the last bracket, to add more.
    const texts = /export default \{([\s\S]*)\}/.exec(original)?.[1]?.trimEnd() ?? "";
    const own = Object.entries(OWN_TEXTS).filter(([name]) => !texts.includes(`"${name}"`));
    const body = `{${texts}${/(^|,)$/.test(texts) ? "" : ","}\n\n  // What Aypa itself says\n${own.map(([name, text]) => `  "${name}": "${text}",\n`).join("")}}`;
    const types = `import type { Translated } from "aypa";\nimport type main from "./${main}.${ending}";\n\n`;
    await create(project, `languages/${locale}`, `${typed ? types : ""}export default ${body}${typed ? " satisfies Translated<typeof main>" : ""};\n`);

    const line = `import ${variable(locale)} from "./${locale}.${ending}";`;
    const entry = `${locale.includes("-") ? `"${locale}"` : locale}${locale === variable(locale) ? "" : `: ${variable(locale)}`},`;
    const parts = /^([\s\S]*\nimport [^\n]*\n)([\s\S]*languages\("[^"]+", \{\r?\n(?: {2}[^\n]*\n)*)(\}\);[\s\S]*)$/.exec(index);
    if (parts) await writeFile(indexFile, `${parts[1]}${line}\n${parts[2]}  ${entry}\n${parts[3]}`);
    else console.log(paint.note(`  Add it to ${indexFile}:\n    ${line}\n    ${entry}`));
    console.log(`  Now translate the texts in ${paint.command(`src/languages/${locale}.${ending}`)}`);
  }
  if (isFirst) {
    console.log(`  In a command: ${paint.command(`import { texts } from "../../languages/index.${ending}";`)}`);
    console.log(`  Add ${paint.command("texts")} to the options in src/client/client.${ending} too, so that Aypa's own texts are translated`);
  }
}

/** "en-US" to "enUS". */
function variable(locale: string): string {
  return locale.replaceAll("-", "");
}

/** Makes a new file in src, and never replaces an existing one. */
async function create({ ending }: Project, path: string, content: string): Promise<void> {
  const file = `src/${path}.${ending}`;
  await mkdir(dirname(file), { recursive: true });
  try {
    await writeFile(file, content, { flag: "wx" });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") throw new AypaError(`${file} already exists`);
    throw error;
  }
  console.log(`${paint.good("✔")} Added ${paint.command(file)}`);
}

async function foldersIn(path: string): Promise<string[]> {
  const entries = await readdir(path, { withFileTypes: true }).catch(() => []);
  return entries.filter((entry) => entry.isDirectory()).map(({ name }) => name);
}

/** "tag add" to "TagAdd". */
function pascal(name: string): string {
  return name.replace(/(?:^|[-_ ]+)(.)/gu, (_, letter: string) => letter.toUpperCase());
}
