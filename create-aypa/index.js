#!/usr/bin/env node
import { spawn } from "node:child_process";
import { cp, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const AYPA = "^1.0.0";
const DEFAULT_FOLDER = "my-bot";
const MANAGERS = ["yarn", "npm", "pnpm", "bun"];
const EXTRAS = {
  moderation: { description: "/ban, /kick, /timeout and /clear" },
  welcome: {
    description: "Greets new members",
    intents: ["guildMembers"],
    note: "Turn on the Server Members Intent on the Bot page of https://discord.com/developers/applications",
  },
  music: {
    description: "Plays audio files in voice channels",
    intents: ["guildVoiceStates"],
    dependencies: { "@snazzah/davey": "^0.2.1" },
    note: "Install FFmpeg for the music: https://ffmpeg.org/download.html",
  },
};
const HELP = `Start a new Discord bot with Aypa.

  yarn create aypa [folder] [options]
  npm create aypa@latest [folder] -- [options]

  --ts, --js         TypeScript or JavaScript
  --extras <names>   ${Object.keys(EXTRAS).join(",")} or none
  --manager <name>   ${MANAGERS.join(", ")}
  --install          Install the packages right away
  --no-install       Leave that to you`;

try {
  await main();
} catch (error) {
  console.error(error.message);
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
      manager: { type: "string" },
      install: { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) return console.log(HELP);
  if (values.ts && values.js) throw new Error("Choose either --ts or --js");
  if (positionals.length > 1) throw new Error("Give one folder name. Put it in quotes if it has spaces.");

  const chosen = {
    folder: positionals[0],
    language: values.ts ? "typescript" : values.js ? "javascript" : undefined,
    extras: values.extras === undefined ? undefined : readExtras(values.extras),
    manager: values.manager === undefined ? undefined : readManager(values.manager),
    install: values.install,
  };
  const answers = process.stdin.isTTY ? await ask(chosen) : chosen;
  const { folder = DEFAULT_FOLDER, language = "javascript", extras = [], manager = currentManager(), install = false } = answers;
  const target = resolve(folder);
  if ((await filesIn(target)).length) throw new Error(`The folder "${target}" already has files in it. Choose another name.`);

  await create(target, { language, extras, manager });
  const installed = install && (await run(`${manager} install`, target));
  if (install && !installed) console.error(`\nThe packages could not be installed. Try "${manager} install" in the new folder.`);
  printNextSteps(target, { extras, manager, installed });
}

/** Asks for what was not given on the command line. */
async function ask(chosen) {
  if (Object.values(chosen).every((value) => value !== undefined)) return chosen;
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  // Ctrl+C and Ctrl+D
  const cancel = () => process.exit(1);
  prompt.on("close", cancel);
  const question = async (text) => (await prompt.question(text)).trim();
  const yes = async (text, preset) => {
    const answer = await question(`${text} (${preset ? "Y/n" : "y/N"}): `);
    return answer ? /^y/i.test(answer) : preset;
  };
  /** Asks again until the answer can be used. */
  const until = async (text, read) => {
    for (;;) {
      try {
        return read(await question(text));
      } catch (error) {
        console.log(error.message);
      }
    }
  };

  let { folder, language, extras, manager, install } = chosen;
  folder ??= (await question(`Folder name (${DEFAULT_FOLDER}): `)) || DEFAULT_FOLDER;
  language ??= (await yes("Use TypeScript?", false)) ? "typescript" : "javascript";
  if (extras === undefined) {
    console.log("\nWhat should the bot have, besides /ping, /roll and /help?");
    Object.entries(EXTRAS).forEach(([name, { description }], i) => console.log(`  ${i + 1}. ${name}: ${description}`));
    extras = await until("Numbers, such as 1,3 (none): ", readExtras);
  }
  manager ??= await until(`Package manager: ${MANAGERS.join(", ")} (${currentManager()}): `, (answer) => readManager(answer || currentManager()));
  install ??= await yes("Install the packages now?", true);
  prompt.off("close", cancel);
  prompt.close();
  return { folder, language, extras, manager, install };
}

/** Reads names or numbers with commas or spaces between them. */
function readExtras(text) {
  const names = Object.keys(EXTRAS);
  const chosen = text.toLowerCase().split(/[\s,]+/).filter((part) => part && part !== "none");
  const extras = chosen.map((part) => names[Number(part) - 1] ?? part);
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
    ".gitignore": "node_modules\n.env\n",
  };
  await mkdir(join(target, "src", "client"), { recursive: true });
  for (const [name, content] of Object.entries(files)) await writeFile(join(target, name), content);
  for (const part of ["base", ...extras]) {
    await copy(part, target, ending);
    await copy(`${part}-${ending}`, target, ending);
  }
}

/** Copies a part of the template. Files that are the same in both languages exist once, as JavaScript. */
async function copy(part, target, ending) {
  const source = fileURLToPath(new URL(`./template/${part}`, import.meta.url));
  const entries = await readdir(source, { recursive: true, withFileTypes: true }).catch(() => []);
  for (const entry of entries.filter((entry) => entry.isFile())) {
    const from = join(entry.parentPath, entry.name);
    const to = join(target, relative(source, from)).replace(/\.js$/, `.${ending}`);
    await mkdir(dirname(to), { recursive: true });
    if (from.endsWith(".js") && ending === "ts") {
      await writeFile(to, (await readFile(from, "utf8")).replace(/(from "\.[^"]*)\.js"/g, '$1.ts"'));
    } else await cp(from, to);
  }
}

function clientFile(extras) {
  const intents = ["guilds", ...extras.flatMap((name) => EXTRAS[name].intents ?? [])];
  const client = `new Client(process.env.BOT_TOKEN, {\n  intents: [${intents.map((name) => `"${name}"`).join(", ")}],\n})`;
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
      dev: `node --watch --env-file=.env src/bot.${ending}`,
      ...(typescript && { check: "tsc" }),
    },
    // Older versions of Node.js cannot run TypeScript files.
    engines: { node: typescript ? ">=22.18" : ">=22.12" },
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
    ...extras.flatMap((extra) => EXTRAS[extra].note ?? []),
    `Start the bot with \`${runWith(manager, "start")}\`.`,
  ];
  return `# ${name}

A Discord bot made with [Aypa](https://aypajs.github.io/Aypa/).

## Start

${steps.map((step, i) => `${i + 1}. ${step}`).join("\n")}

While you work on the bot, \`${runWith(manager, "dev")}\` starts it again after every change.

## Files

| Where | What |
| - | - |
| \`src/bot.${ending}\` | Starts the bot |
| \`src/client/client.${ending}\` | The client and its settings |
| \`src/commands\` | One file for each command, in a folder for each category |
| \`src/events\` | One file for each event |
| \`src/utils\` | Your own helpers |

Everything in \`src/commands\` and \`src/events\` is loaded by itself, except names that start with \`_\`.

## Add commands and events

\`\`\`sh
${runWith(manager, "aypa gen command")}
${runWith(manager, "aypa gen event")}
\`\`\`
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
    ...(folder ? [`cd ${folder.includes(" ") ? `"${folder}"` : folder}`] : []),
    ...(installed ? [] : [`${manager} install`]),
    "Put your bot's token in the .env file",
    ...extras.flatMap((name) => EXTRAS[name].note ?? []),
    runWith(manager, "start"),
  ];
  console.log(`\nYour bot is in ${target}\n\nNext steps:\n${steps.map((step, i) => `  ${i + 1}. ${step}`).join("\n")}`);
  console.log(`\nAdd commands and events with: ${runWith(manager, "aypa gen")}`);
  console.log("How to get a token: https://aypajs.github.io/Aypa/guide/getting-started");
}
