#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { type ClientEvents, NEEDED_INTENTS } from "./client/events.js";
import { AypaError } from "./errors.js";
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
  reactionAdd: "reaction",
  reactionRemove: "reaction",
  reactionsClear: "reactions",
  voiceChange: "change",
  voiceStatusUpdate: "change",
  voiceEffect: "effect",
  voiceStartUpdate: "change",
  interactionCreate: "interaction",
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

const HELP = `Add something to a bot that was made with create-aypa.

  aypa                                      Choose from a menu
  aypa new                                  Make a new bot
  aypa add command [name] [--category x]    Add a command
  aypa add event [names...]                 Add one or more events`;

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
    options: { category: { type: "string", short: "c" }, help: { type: "boolean", short: "h" } },
  });
  if (values.help) return console.log(HELP);
  let [action, kind, ...names] = positionals;
  action ??= await choose("What do you want to do?", [
    { name: "add", hint: "A command or an event for this bot" },
    { name: "new", hint: "Another bot" },
  ]);
  if (action === "new") return makeBot();
  if (action !== "add") throw new AypaError(`There is no "${action}".\n\n${HELP}`);
  const project = await readProject();
  kind ??= await choose("What do you want to add?", [{ name: "command" }, { name: "event" }]);
  if (kind === "command") await makeCommand(project, names.join(" "), values.category);
  else if (kind === "event") await makeEvents(project, names);
  else throw new AypaError(`Aypa can add a command or an event, not "${kind}"`);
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
  // Only our own command lines, because they run in a shell.
  const lines: Record<string, string> = { yarn: "yarn create aypa", pnpm: "pnpm create aypa", bun: "bun create aypa" };
  const line = lines[project?.manager ?? ""] ?? "npm create aypa@latest";
  // Next to the bot that this was started in, not inside of it. On Windows, package managers only start through the shell.
  const { status } = spawnSync(line, { cwd: project ? resolve("..") : ".", stdio: "inherit", shell: true });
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
