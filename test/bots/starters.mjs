// Makes bots with create-aypa and adds files with "aypa add", checks their types, and runs them.
import { spawn } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync } from "node:fs";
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
  const events = [...readFileSync(cli, "utf8").matchAll(/^ {4}(\w+): "/gm)].map(([, event]) => event);
  await run(folder, cli, "add", "command", "tag add", "--category", "fun");
  await run(folder, cli, "add", "event", ...events.filter((event) => !["ready", "error", "memberAdd"].includes(event)));
  if (language === "ts") await run(folder, tsc);
  console.log(`ok ${name}, ${events.length} events`);
}

await Promise.all([check("ts-basic", "ts", "none"), check("js-basic", "js", "none")]);
await Promise.all([check("ts-extras", "ts", "moderation,welcome,music"), check("js-extras", "js", "moderation,welcome,music")]);
