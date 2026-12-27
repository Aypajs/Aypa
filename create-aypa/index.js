#!/usr/bin/env node
import { cp, mkdir, readdir, writeFile } from "node:fs/promises";
import { basename, join, relative, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const AYPA = "^0.9.0";
const DEFAULT_FOLDER = "my-bot";
const HELP = `Start a new Discord bot with Aypa.

  yarn create aypa [folder] [--ts | --js]
  npm create aypa@latest [folder] -- [--ts | --js]`;

try {
  await main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { ts: { type: "boolean" }, js: { type: "boolean" }, help: { type: "boolean", short: "h" } },
  });
  if (values.help) return console.log(HELP);
  if (values.ts && values.js) throw new Error("Choose either --ts or --js");
  if (positionals.length > 1) throw new Error("Give one folder name. Put it in quotes if it has spaces.");

  const chosen = { folder: positionals[0], typescript: values.ts ? true : values.js ? false : undefined };
  const { folder, typescript } = process.stdin.isTTY ? await ask(chosen) : chosen;
  const target = resolve(folder ?? DEFAULT_FOLDER);
  if ((await filesIn(target)).length) throw new Error(`The folder "${target}" already has files in it. Choose another name.`);

  await create(target, typescript ?? false);
  printNextSteps(target);
}

/** Asks for what was not given on the command line. */
async function ask({ folder, typescript }) {
  if (folder !== undefined && typescript !== undefined) return { folder, typescript };
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  // Ctrl+C and Ctrl+D
  const cancel = () => process.exit(1);
  prompt.on("close", cancel);
  folder ??= (await prompt.question(`Folder name (${DEFAULT_FOLDER}): `)).trim() || DEFAULT_FOLDER;
  typescript ??= /^y/i.test((await prompt.question("Use TypeScript? (y/N): ")).trim());
  prompt.off("close", cancel);
  prompt.close();
  return { folder, typescript };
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

async function create(target, typescript) {
  const language = typescript ? "ts" : "js";
  await mkdir(target, { recursive: true });
  await cp(fileURLToPath(new URL(`./template/${language}`, import.meta.url)), target, { recursive: true });
  const write = (name, content) => writeFile(join(target, name), content);
  await write("package.json", json(packageFile(basename(target), language)));
  await write(".env", "# From the Bot page of https://discord.com/developers/applications\nBOT_TOKEN=\n");
  // Keeps the token out of Git.
  await write(".gitignore", "node_modules\n.env\n");
}

function packageFile(name, language) {
  const typescript = language === "ts";
  return {
    name: name.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || DEFAULT_FOLDER,
    version: "1.0.0",
    private: true,
    type: "module",
    scripts: {
      start: `node --env-file=.env bot.${language}`,
      dev: `node --watch --env-file=.env bot.${language}`,
      ...(typescript && { check: "tsc" }),
    },
    // Older versions of Node.js cannot run TypeScript files.
    engines: { node: typescript ? ">=22.18" : ">=22.12" },
    dependencies: { aypa: AYPA },
    ...(typescript && { devDependencies: { "@types/node": "^22.0.0", typescript: "^7.0.0" } }),
  };
}

function json(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function printNextSteps(target) {
  const [manager = "npm"] = /^(npm|yarn|pnpm|bun)(?=\/)/.exec(process.env.npm_config_user_agent ?? "") ?? [];
  const folder = relative(process.cwd(), target);
  const steps = [
    ...(folder ? [`cd ${folder.includes(" ") ? `"${folder}"` : folder}`] : []),
    `${manager} install`,
    "Put your bot's token in the .env file",
    `${manager} ${manager === "bun" ? "run " : ""}start`,
  ];
  console.log(`\nYour bot is in ${target}\n\nNext steps:\n${steps.map((step, i) => `  ${i + 1}. ${step}`).join("\n")}`);
  console.log("\nHow to get a token: https://aypajs.github.io/Aypa/guide/getting-started");
}
