import { fork } from "node:child_process";
import { existsSync } from "node:fs";
import { ENV_OPTION } from "../dev.js";
import { AypaError } from "../errors.js";
import { paint } from "../prompts.js";
import type { Finding } from "./examine.js";

/** How long a bot may take to connect, in milliseconds. */
const TIMEOUT = 30_000;

/** Looks for mistakes in a bot and its settings on Discord, and says how to fix them. The bot does not go online. */
export async function runDoctor(file: string): Promise<void> {
  if (!existsSync(file)) throw new AypaError(`There is no file "${file}"`);
  const node = checkNode(file);
  const findings = node.state === "bad" ? [node] : [node, ...(await askBot(file))];
  for (const { state, text, fix } of findings) {
    const sign = { good: paint.good("✔"), bad: paint.bad("✖"), note: paint.note("!") }[state];
    console.log(`${sign} ${text}${fix ? `\n  ${paint.quiet("→")} ${fix}` : ""}`);
  }
  const bad = findings.filter(({ state }) => state === "bad").length;
  console.log(bad ? `\n${paint.bad(`${bad} ${bad === 1 ? "problem" : "problems"} to fix`)}` : `\n${paint.good("Nothing stops your bot from working")}`);
  if (bad) process.exitCode = 1;
}

function checkNode(file: string): Finding {
  const [major = 0, minor = 0] = process.versions.node.split(".").map(Number);
  const needed = file.endsWith(".ts") ? 18 : 12;
  if (major > 22 || (major === 22 && minor >= needed)) return { state: "good", text: `Node.js ${process.versions.node} is new enough` };
  return { state: "bad", text: `Node.js ${process.versions.node} is too old. The bot needs 22.${needed}`, fix: "Install a newer one from https://nodejs.org" };
}

/** Starts the bot, which answers with what it finds instead of connecting. */
function askBot(file: string): Promise<Finding[]> {
  return new Promise((done) => {
    // From dist/cli.js, where the build puts this code.
    const bot = fork(file, { execArgv: ["--import", new URL("./doctor/preload.js", import.meta.url).href, ENV_OPTION] });
    const end = (findings: Finding[]) => {
      clearTimeout(timer);
      done(findings);
      bot.kill();
    };
    const missing = (text: string) => end([{ state: "bad", text, fix: `Call client.connect() in ${file}, or name the file that does: aypa doctor <file>` }]);
    const timer = setTimeout(() => missing(`The bot did not connect within ${TIMEOUT / 1000} seconds`), TIMEOUT);
    bot.on("message", (message) => {
      // The bot may send messages of its own.
      if (Array.isArray(message)) end(message as Finding[]);
    });
    // Unlike "exit", this comes after the last message.
    bot.once("close", () => missing("The bot ended before it connected"));
  });
}
