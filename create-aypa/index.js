#!/usr/bin/env node
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { askText, askYesNo, canAsk, choose, chooseMany, paint } from "./prompts.js";

const AYPA = "^1.6.0";
const DEFAULT_FOLDER = "my-bot";
const MANAGERS = ["yarn", "npm", "pnpm", "bun"];
const EXTRAS = {
  moderation: { description: "/ban, /kick, /timeout and /clear" },
  welcome: {
    description: "Greets new members",
    intents: ["guildMembers"],
  },
  music: {
    description: "Plays audio files in voice channels",
    intents: ["guildVoiceStates"],
    dependencies: { "@snazzah/davey": "^0.2.1" },
    note: "Install FFmpeg for the music: https://ffmpeg.org/download.html",
  },
  tickets: {
    description: "Private threads between members and your team",
    // Only for reading closed tickets, so the client does not need it.
    portal: ["messageContent"],
  },
  reminders: { description: "/remind, also after a restart", saves: true },
  levels: { description: "Points for writing messages, /rank and /leaderboard", intents: ["guildMessages"], saves: true },
  roles: { description: "Members pick their own roles with buttons or a menu", saves: true },
  giveaways: { description: "/giveaway, with winners drawn on time", saves: true },
  logs: {
    description: "Deleted and edited messages, joins, leaves and bans in a channel",
    intents: ["guildMembers", "guildModeration", "guildMessages", "messageContent"],
    cache: { messages: 100 },
    saves: true,
  },
};
/** Intents that Discord only gives to bots with a switch in the developer portal. */
const SWITCHES = { guildMembers: "Server Members Intent", messageContent: "Message Content Intent" };
/** The first Node.js that can save things in a file. */
const SAVING = [22, 13];
const HELP = `Start a new Discord bot with Aypa.

  yarn create aypa [folder] [options]
  npm create aypa@latest [folder] -- [options]

  --ts, --js         TypeScript or JavaScript
  --extras <names>   ${Object.keys(EXTRAS).join(",")} or none
  --manager <name>   ${MANAGERS.join(", ")}
  --add <names>      Add extras to the bot in this folder
  --install          Install the packages right away
  --no-install       Leave that to you`;

try {
  await main();
} catch (error) {
  console.error(paint.bad(error.message));
  process.exitCode = 1;
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    allowNegative: true,
    options: {
      ts: { type: "boolean" },
      js: { type: "boolean" },
      extras: { type: "string" },
      add: { type: "string" },
      manager: { type: "string" },
      install: { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) return console.log(HELP);
  if (values.add !== undefined) return addExtras(readExtras(values.add));
  if (values.ts && values.js) throw new Error("Choose either --ts or --js");
  if (positionals.length > 1) throw new Error("Give one folder name. Put it in quotes if it has spaces.");

  const chosen = {
    folder: positionals[0],
    language: values.ts ? "typescript" : values.js ? "javascript" : undefined,
    extras: values.extras === undefined ? undefined : readExtras(values.extras),
    manager: values.manager === undefined ? undefined : readManager(values.manager),
    install: values.install,
  };
  if (canAsk) console.log(`\n${paint.title("Aypa")} ${paint.quiet("Let's make your Discord bot")}\n`);
  const answers = canAsk ? await ask(chosen) : chosen;
  const { folder = DEFAULT_FOLDER, language = "javascript", extras = [], manager = currentManager(), install = false } = answers;
  const target = resolve(folder);
  await checkFolder(folder);

  await create(target, { language, extras, manager });
  const installed = install && (await run(`${manager} install`, target));
  if (install && !installed) console.error(paint.bad(`\nThe packages could not be installed. Try "${manager} install" in the new folder.`));
  printNextSteps(target, { extras, manager, installed });
}

/** Asks for what was not given on the command line. */
async function ask({ folder, language, extras, manager, install }) {
  folder ??= await askText("Folder name:", {
    preset: DEFAULT_FOLDER,
    async read(answer) {
      await checkFolder(answer);
      return answer;
    },
  });
  language ??= (await choose("Language?", [{ name: "TypeScript" }, { name: "JavaScript" }])).toLowerCase();
  extras ??= await chooseMany(
    "What should the bot have, besides /ping, /roll and /help?",
    Object.entries(EXTRAS).map(([name, { description }]) => ({ name, hint: description })),
  );
  manager ??= await choose("Package manager?", MANAGERS.map((name) => ({ name })), currentManager());
  install ??= await askYesNo("Install the packages now?", true);
  return { folder, language, extras, manager, install };
}

/** Reads names with commas or spaces between them. */
function readExtras(text) {
  const names = Object.keys(EXTRAS);
  const extras = text.toLowerCase().split(/[\s,]+/).filter((part) => part && part !== "none");
  const unknown = extras.find((name) => !names.includes(name));
  if (unknown) throw new Error(`There is no "${unknown}". Choose from ${names.join(", ")}.`);
  return names.filter((name) => extras.includes(name));
}

function readManager(text) {
  const manager = text.toLowerCase();
  if (!MANAGERS.includes(manager)) throw new Error(`The package manager has to be one of ${MANAGERS.join(", ")}.`);
  return manager;
}

/** The package manager that started this. */
function currentManager() {
  return /^(npm|yarn|pnpm|bun)(?=\/)/.exec(process.env.npm_config_user_agent ?? "")?.[0] ?? "npm";
}

async function checkFolder(folder) {
  const target = resolve(folder);
  if ((await filesIn(target)).length) throw new Error(`The folder "${target}" already has files in it. Choose another name.`);
}

async function filesIn(folder) {
  try {
    // A new repository is still empty.
    return (await readdir(folder)).filter((name) => name !== ".git");
  } catch (error) {
    if (error.code === "ENOENT") return [];
    if (error.code === "ENOTDIR") throw new Error(`"${folder}" is a file. Choose another name.`);
    throw error;
  }
}

async function create(target, { language, extras, manager }) {
  const ending = language === "typescript" ? "ts" : "js";
  const files = {
    [`src/client/client.${ending}`]: clientFile(extras),
    "package.json": json(packageFile(basename(target), ending, extras)),
    "aypa.json": json({ language, packageManager: manager }),
    "README.md": readme(basename(target), { extras, manager, ending }),
    ".env": "# From the Bot page of https://discord.com/developers/applications\nBOT_TOKEN=\n",
    // Keeps the token out of Git.
    ".gitignore": "node_modules\n.env\n/data\n",
  };
  await mkdir(join(target, "src", "client"), { recursive: true });
  for (const [name, content] of Object.entries(files)) await writeFile(join(target, name), content);
  for (const part of ["base", ...extras]) {
    await copy(part, target, ending);
    await copy(`${part}-${ending}`, target, ending);
  }
}

/** Adds extras to an existing bot. Its files stay as they are, so this only says what to change in them. */
async function addExtras(extras) {
  const project = JSON.parse(
    await readFile("aypa.json", "utf8").catch(() => {
      throw new Error("There is no aypa.json here. Run this in the folder of a bot that was made with create-aypa");
    }),
  );
  if (!extras.length) throw new Error(`Choose from ${Object.keys(EXTRAS).join(", ")}.`);
  const ending = project.language === "typescript" ? "ts" : "js";
  const steps = [];
  for (const extra of extras) {
    const files = [...(await copy(extra, ".", ending, false)), ...(await copy(`${extra}-${ending}`, ".", ending, false))];
    for (const { path, added } of files) {
      if (added) console.log(`${paint.good("✔")} Added ${paint.command(path)}`);
      else console.log(paint.note(`  ${path} already exists and stays as it is`));
    }
    const { dependencies = {} } = EXTRAS[extra];
    for (const [name, version] of Object.entries(dependencies)) {
      steps.push(paint.command(`${project.packageManager === "npm" ? "npm install" : `${project.packageManager} add`} ${name}@${version}`));
    }
    if (extra === "music") steps.push(`Give the client a name in src/client/client.${ending}, and add the voice:\n\n     import { voice } from "aypa/voice";\n\n     const client = new Client(…); // This was "export default new Client(…);"\n     export const audio = client.use(voice());\n     export default client;\n`);
  }
  const intents = settingOf(extras, "intents");
  if (intents.length) steps.push(`Add ${intents.map((name) => `"${name}"`).join(", ")} to the intents in src/client/client.${ending}, unless they are there`);
  const cache = cacheOf(extras);
  if (cache) steps.push(`Add this below the intents in src/client/client.${ending}:\n\n     ${cache}\n`);
  steps.push(...notesOf(extras));
  if (extras.some((extra) => EXTRAS[extra].saves)) steps.unshift(...(await savingSteps(project.packageManager)));
  if (steps.length) console.log(`\n${paint.title("Next steps")}\n${steps.map((step, i) => `  ${i + 1}. ${step}`).join("\n")}`);
}

/** What bots that were made earlier need for `aypa/storage`. */
async function savingSteps(manager) {
  const steps = [];
  const installed = await readFile("node_modules/aypa/package.json", "utf8").then((text) => JSON.parse(text).version, () => "0.0");
  if (!isFrom(installed, [1, 6])) steps.push(paint.command(`${manager === "npm" ? "npm install" : `${manager} add`} aypa@${AYPA}`));
  if (!isFrom(process.versions.node, SAVING)) steps.push(`Install Node.js ${SAVING.join(".")} or newer: https://nodejs.org`);
  const ignored = await readFile(".gitignore", "utf8").catch(() => "");
  if (!/^\/?data\/?\r?$/m.test(ignored)) steps.push('Add "/data" to the .gitignore file. The bot saves things about people in that folder');
  return steps;
}

function isFrom(version, [major, minor]) {
  const [ownMajor, ownMinor] = version.split(".").map(Number);
  return ownMajor > major || (ownMajor === major && ownMinor >= minor);
}

/**
 * Copies a part of the template, and returns its files. Those that are the same in both languages exist once,
 * as JavaScript.
 */
async function copy(part, target, ending, replace = true) {
  const source = fileURLToPath(new URL(`./template/${part}`, import.meta.url));
  const entries = await readdir(source, { recursive: true, withFileTypes: true }).catch(() => []);
  const files = [];
  for (const entry of entries.filter((entry) => entry.isFile())) {
    const from = join(entry.parentPath, entry.name);
    const to = join(target, relative(source, from)).replace(/\.js$/, `.${ending}`);
    const added = replace || !existsSync(to);
    files.push({ path: relative(target, to).replaceAll("\\", "/"), added });
    if (!added) continue;
    await mkdir(dirname(to), { recursive: true });
    if (from.endsWith(".js") && ending === "ts") {
      await writeFile(to, (await readFile(from, "utf8")).replace(/(from "\.[^"]*)\.js"/g, '$1.ts"'));
    } else await cp(from, to);
  }
  return files;
}

/** What the extras need of something, each only once. */
function settingOf(extras, setting) {
  return [...new Set(extras.flatMap((name) => EXTRAS[name][setting] ?? []))];
}

/** What to do outside of the bot. */
function notesOf(extras) {
  const switches = Object.keys(SWITCHES).filter((name) => [...settingOf(extras, "intents"), ...settingOf(extras, "portal")].includes(name));
  const names = switches.map((name) => `the ${SWITCHES[name]}`).join(" and ");
  return [...(names ? [`Turn on ${names} on the Bot page of https://discord.com/developers/applications`] : []), ...settingOf(extras, "note")];
}

/** The line for what the bot has to remember, if there is something. */
function cacheOf(extras) {
  const cache = Object.assign({}, ...extras.map((name) => EXTRAS[name].cache));
  const parts = Object.entries(cache).map(([name, value]) => `${name}: ${value}`);
  return parts.length ? `cache: { ${parts.join(", ")} },` : "";
}

function clientFile(extras) {
  const intents = ["guilds", ...settingOf(extras, "intents")];
  const cache = cacheOf(extras);
  const client = `new Client(process.env.BOT_TOKEN, {\n  intents: [${intents.map((name) => `"${name}"`).join(", ")}],\n${cache && `  // For showing what deleted messages said.\n  ${cache}\n`}})`;
  if (!extras.includes("music")) return `import { Client } from "aypa";\n\nexport default ${client};\n`;
  return `import { Client } from "aypa";
import { voice } from "aypa/voice";

const client = ${client};

/** Joins voice channels and plays audio. */
export const audio = client.use(voice());

export default client;
`;
}

function packageFile(name, ending, extras) {
  const typescript = ending === "ts";
  return {
    name: name.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || DEFAULT_FOLDER,
    version: "1.0.0",
    private: true,
    type: "module",
    scripts: {
      start: `node --env-file=.env src/bot.${ending}`,
      dev: "aypa dev",
      test: `node --test "test/*.test.${ending}"`,
      ...(typescript && { check: "tsc" }),
    },
    // Older versions of Node.js cannot run TypeScript files.
    engines: { node: typescript ? ">=22.18" : extras.some((extra) => EXTRAS[extra].saves) ? `>=${SAVING.join(".")}` : ">=22.12" },
    dependencies: Object.assign({}, ...extras.map((extra) => EXTRAS[extra].dependencies), { aypa: AYPA }),
    ...(typescript && { devDependencies: { "@types/node": "^22.0.0", typescript: "^7.0.0" } }),
  };
}

function json(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/** How to run a script of the bot, or the aypa program. */
function runWith(manager, name) {
  if (manager === "yarn" || manager === "pnpm") return `${manager} ${name}`;
  if (name.startsWith("aypa")) return `${manager === "bun" ? "bunx" : "npx"} ${name}`;
  return manager === "npm" && name === "start" ? "npm start" : `${manager} run ${name}`;
}

function readme(name, { extras, manager, ending }) {
  const steps = [
    `Install the packages with \`${manager} install\`.`,
    "Put your bot's token in the `.env` file. Never share that file.",
    ...notesOf(extras),
    `Start the bot with \`${runWith(manager, "start")}\`.`,
  ];
  return `# ${name}

A Discord bot made with [Aypa](https://aypajs.github.io/Aypa/).

## Start

${steps.map((step, i) => `${i + 1}. ${step}`).join("\n")}

While you work on the bot, \`${runWith(manager, "dev")}\` swaps the files that you change, without a restart.

## Files

| Where | What |
| - | - |
| \`src/bot.${ending}\` | Starts the bot |
| \`src/client/client.${ending}\` | The client and its settings |
| \`src/commands\` | One file for each command, in a folder for each category |
| \`src/events\` | One file for each event |
| \`src/utils\` | Your own helpers |
| \`test\` | Tests for the bot |

Everything in \`src/commands\` and \`src/events\` is loaded by itself, except names that start with \`_\`.

## Add more

\`\`\`sh
${runWith(manager, "aypa add command")}
${runWith(manager, "aypa add event")}
${runWith(manager, "aypa add task")}
${runWith(manager, "aypa add extra")}
\`\`\`

\`${runWith(manager, "aypa add")}\` shows everything there is: buttons, forms, right-click commands and languages too.
Tasks are things that the bot does by itself at certain times.

If something does not work, \`${runWith(manager, "aypa doctor")}\` finds out why.

The bot can save settings and points with [\`aypa/storage\`](https://aypajs.github.io/Aypa/guide/saving). They are in the
\`data\` folder, which Git leaves out. Copy it when you move the bot to another computer.

## Test the bot

\`${runWith(manager, "test")}\` tries the bot without Discord. It needs no token. See the
[guide about tests](https://aypajs.github.io/Aypa/guide/testing) to add your own.
`;
}

/** Runs one of our own command lines in a folder. Resolves with whether it worked. */
function run(line, cwd) {
  return new Promise((done) => {
    // On Windows, package managers only start through the shell.
    const child = spawn(line, { cwd, stdio: "inherit", shell: true });
    child.on("error", () => done(false));
    child.on("close", (code) => done(code === 0));
  });
}

function printNextSteps(target, { extras, manager, installed }) {
  const folder = relative(process.cwd(), target);
  const steps = [
    ...(folder ? [paint.command(`cd ${folder.includes(" ") ? `"${folder}"` : folder}`)] : []),
    ...(installed ? [] : [paint.command(`${manager} install`)]),
    "Put your bot's token in the .env file",
    ...notesOf(extras),
    paint.command(runWith(manager, "start")),
  ];
  console.log(`\n${paint.good("✔")} Your bot is in ${target}\n\n${paint.title("Next steps")}\n${steps.map((step, i) => `  ${i + 1}. ${step}`).join("\n")}`);
  console.log(`\nAdd commands, events and more with ${paint.command(runWith(manager, "aypa add"))}`);
  console.log(paint.quiet("How to get a token: https://aypajs.github.io/Aypa/guide/getting-started"));
}
