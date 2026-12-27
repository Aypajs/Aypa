#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { createInterface, type Interface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { type ClientEvents, NEEDED_INTENTS } from "./client.js";
import { AypaError } from "./errors.js";

/** The events, with the names for what they bring. The most used ones are first. */
const EVENTS: Record<keyof ClientEvents, string> = {
  ready: "",
  messageCreate: "message",
  messageUpdate: "message",
  messageDelete: "message",
  memberAdd: "member",
  memberUpdate: "member",
  memberRemove: "member",
  guildAdd: "guild",
  guildUpdate: "guild, old",
  guildRemove: "guild",
  reactionAdd: "reaction",
  reactionRemove: "reaction",
  reactionsClear: "reactions",
  voiceChange: "change",
  voiceStatusUpdate: "change",
  interactionCreate: "interaction",
  banAdd: "ban",
  banRemove: "ban",
  channelCreate: "channel",
  channelUpdate: "channel, old",
  channelDelete: "channel",
  threadCreate: "thread",
  threadUpdate: "thread, old",
  threadDelete: "thread",
  roleCreate: "role",
  roleUpdate: "role, old",
  roleDelete: "role",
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
  auditLogEntry: "entry",
  autoModAction: "action",
  purchaseCreate: "purchase",
  purchaseUpdate: "purchase",
  purchaseDelete: "purchase",
  subscriptionCreate: "subscription",
  subscriptionUpdate: "subscription",
  subscriptionDelete: "subscription",
  error: "error",
  disconnect: "info",
  raw: "packet",
};
const EVENT_NAMES = Object.keys(EVENTS) as (keyof ClientEvents)[];

const HELP = `Add something to a bot that was made with create-aypa.

  aypa                                      Choose from a menu
  aypa new                                  Make a new bot
  aypa gen command [name] [--category x]    Make a file for a command
  aypa gen event [names...]                 Make a file for one or more events`;

interface Project {
  ending: "ts" | "js";
  manager: string;
}

type Ask = (question: string) => Promise<string>;

try {
  await main();
} catch (error) {
  // parseArgs() has clear messages for wrong options.
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { category: { type: "string", short: "c" }, help: { type: "boolean", short: "h" } },
  });
  if (values.help) return console.log(HELP);
  const { ask, close } = openPrompt();
  let [action, kind, ...names] = positionals;
  try {
    action ??= await choose(ask, "What do you want to do?", ["new", "generate"]);
    if (action === "gen" || action === "generate") {
      const project = await readProject();
      kind ??= await choose(ask, "What do you want to make?", ["command", "event"]);
      if (kind === "command") await makeCommand(ask, project, names.join(" "), values.category);
      else if (kind === "event") await makeEvents(ask, project, names);
      else throw new AypaError(`Aypa can make a command or an event, not "${kind}"`);
    } else if (action !== "new") throw new AypaError(`There is no "${action}".\n\n${HELP}`);
  } finally {
    close();
  }
  // Asks its own questions, so ours have to be over.
  if (action === "new") await makeBot();
}

/** Only listens to the keyboard once there is a question, so that this also works in scripts. */
function openPrompt(): { ask: Ask; close(): void } {
  let prompt: Interface | undefined;
  let answers: AsyncIterator<string> | undefined;
  return {
    async ask(question) {
      prompt ??= createInterface({ input: process.stdin, output: process.stdout });
      answers ??= prompt[Symbol.asyncIterator]();
      prompt.setPrompt(question);
      prompt.prompt();
      const { value, done } = await answers.next();
      // Ctrl+C, Ctrl+D, or nobody there to answer.
      if (done) process.exit(1);
      return value.trim();
    },
    close: () => prompt?.close(),
  };
}

/** Asks until the answer is the number or the name of a choice. */
async function choose(ask: Ask, question: string, choices: readonly string[]): Promise<string> {
  console.log(question);
  choices.forEach((choice, i) => console.log(`  ${i + 1}. ${choice}`));
  for (;;) {
    const answer = await ask("Number: ");
    const choice = choices[Number(answer) - 1] ?? choices.find((name) => name === answer);
    if (choice) return choice;
  }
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

async function makeCommand(ask: Ask, project: Project, name: string, category: string | undefined): Promise<void> {
  name ||= await ask("Name of the command, such as ban or tag add: ");
  name = name.replace(/^\//, "").toLowerCase();
  if (!/^[-_\p{L}\p{N}]{1,32}( [-_\p{L}\p{N}]{1,32}){0,2}$/u.test(name)) {
    throw new AypaError(`"${name}" cannot be the name of a command. Use up to 32 letters, numbers, - and _, and spaces only for subcommands`);
  }
  if (category === undefined) {
    const existing = await foldersIn("src/commands");
    category = (await ask(`Category${existing.length ? `, such as ${existing.join(", ")}` : ""} (general): `)) || "general";
  }
  category = category.toLowerCase();
  // It becomes a folder, so nothing that leads somewhere else.
  if (!/^[\p{L}\p{N}][-_ \p{L}\p{N}]*$/u.test(category)) {
    throw new AypaError(`"${category}" cannot be the name of a category. Use letters, numbers and -`);
  }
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

async function makeEvents(ask: Ask, project: Project, names: string[]): Promise<void> {
  if (!names.length) {
    const cells = EVENT_NAMES.map((name, i) => `${String(i + 1).padStart(4)}. ${name}`.padEnd(30));
    for (let i = 0; i < cells.length; i += 3) console.log(cells.slice(i, i + 3).join("").trimEnd());
    names = (await ask("Numbers or names, such as 1,5: ")).split(/[\s,]+/).filter(Boolean);
    if (!names.length) throw new AypaError("You did not choose an event");
  }
  const events = names.map((name) => {
    const event = EVENT_NAMES[Number(name) - 1] ?? EVENT_NAMES.find((event) => event === name);
    if (!event) throw new AypaError(`There is no event "${name}". See the list with: aypa gen event`);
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
    if (intents) console.log(`  Needs the ${intents.join(" or ")} intent in src/client/client.${project.ending}`);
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
  console.log(`Made ${file}`);
}

async function foldersIn(path: string): Promise<string[]> {
  const entries = await readdir(path, { withFileTypes: true }).catch(() => []);
  return entries.filter((entry) => entry.isDirectory()).map(({ name }) => name);
}

/** "tag add" to "TagAdd". */
function pascal(name: string): string {
  return name.replace(/(?:^|[-_ ]+)(.)/gu, (_, letter: string) => letter.toUpperCase());
}
