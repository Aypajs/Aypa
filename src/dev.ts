import { type ChildProcess, fork, spawn } from "node:child_process";
import { existsSync, type FSWatcher, watch } from "node:fs";
import { readdir } from "node:fs/promises";
import module from "node:module";
import { join, relative } from "node:path";
import { AypaError } from "./errors.js";
import { type Envelope, open, STOP_TIMEOUT } from "./processes/messages.js";
import { paint } from "./prompts.js";
import { DEV, type FromBot, type ToBot } from "./reload/messages.js";

/** Editors often write a file in several steps. */
const DELAY = 100;
const ENV_FILE = ".env";
/** Reads the token, if the file is there. */
export const ENV_OPTION = `--env-file-if-exists=${ENV_FILE}`;

/** Runs a bot, and swaps files that change while it stays online. Restarts it if that is not possible. */
export async function runDev(file: string): Promise<void> {
  if (!existsSync(file)) throw new AypaError(`There is no file "${file}"`);
  if (typeof module.registerHooks !== "function") {
    console.log(paint.note(`Node.js ${process.version} cannot swap files, so the bot restarts after every change. That needs 22.15 or newer`));
    spawn(process.execPath, ["--watch", ENV_OPTION, file], { stdio: "inherit" }).once("exit", (code) => process.exit(code ?? 1));
    // Ctrl+C reaches the bot too, which decides when to end.
    process.on("SIGINT", () => {});
    return;
  }
  const runner = new Runner(file);
  await runner.watchFolders();
  runner.start();
}

class Runner {
  readonly #file: string;
  #bot: ChildProcess | undefined;
  #stopping: Promise<void> | undefined;
  /** Whether Ctrl+C was pressed. */
  #ending = false;
  readonly #folders = new Map<string, FSWatcher>();
  readonly #changed = new Set<string>();
  #timer: NodeJS.Timeout | undefined;

  constructor(file: string) {
    this.#file = file;
    for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => void this.#end());
  }

  start(): void {
    if (this.#bot) return;
    const bot = fork(this.#file, {
      // From dist/cli.js, where the build puts this code.
      execArgv: ["--import", new URL("./reload/index.js", import.meta.url).href, ENV_OPTION],
      env: { ...process.env, [DEV]: "1" },
    });
    this.#bot = bot;
    bot.on("message", (message) => {
      const received = open<FromBot>(message);
      if (received && !this.#stopping) this.#receive(received);
    });
    bot.once("exit", (code) => {
      this.#bot = undefined;
      if (this.#ending || this.#stopping) return;
      console.log(code ? paint.bad(`The bot stopped with code ${code}. It starts again after your next change`) : paint.note("The bot ended. It starts again after your next change"));
    });
  }

  /** Watches every folder of the project by itself, because node_modules is too large to watch. */
  async watchFolders(): Promise<void> {
    const found = new Set(await foldersIn("."));
    for (const [folder, watcher] of this.#folders) {
      if (found.has(folder)) continue;
      watcher.close();
      this.#folders.delete(folder);
    }
    for (const folder of found) {
      if (this.#folders.has(folder)) continue;
      try {
        const watcher = watch(folder, (_, name) => this.#notice(folder, name));
        // The folder was removed.
        watcher.on("error", () => watcher.close());
        this.#folders.set(folder, watcher);
      } catch {
        // It was removed just now.
      }
    }
  }

  #notice(folder: string, name: string | null): void {
    // A name without an ending may be a new folder with files in it.
    if (name && /\.[^.]+$/.test(name) && !/\.([cm]?[jt]s|json)$/.test(name) && name !== ENV_FILE) return;
    this.#changed.add(name ? join(folder, name) : folder);
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => void this.#handle(), DELAY);
  }

  async #handle(): Promise<void> {
    const files = [...this.#changed];
    this.#changed.clear();
    await this.watchFolders();
    // The next bot reads the newest files anyway.
    if (this.#ending || this.#stopping) return;
    if (!this.#bot) this.start();
    else if (files.includes(ENV_FILE)) await this.#restart([ENV_FILE]);
    else send(this.#bot, { type: "changed", files: files.filter((file) => /\.[^.\\/]+$/.test(file)) });
  }

  #receive(message: FromBot): void {
    if (message.type === "notReloaded") {
      console.error(`${paint.bad("✖")} ${message.message}\n${paint.quiet("  The bot goes on with what it had before")}`);
    } else if (message.restart.length) void this.#restart(message.restart);
    else if (message.files.length) console.log(`${paint.good("✔")} Reloaded ${names(message.files)}`);
    if (message.type === "reloaded" && message.syncError !== undefined) {
      console.error(`${paint.bad("✖")} The commands could not be synced: ${message.syncError}\n${paint.quiet("  Aypa tries again after your next change")}`);
    }
  }

  async #restart(files: string[]): Promise<void> {
    if (this.#stopping) return;
    console.log(`${paint.note("↻")} Restarting because of ${names(files)}`);
    await this.#stop();
    if (!this.#ending) this.start();
  }

  async #stop(): Promise<void> {
    const bot = this.#bot;
    if (!bot) return;
    this.#stopping = new Promise((resolve) => {
      const timer = setTimeout(() => bot.kill("SIGKILL"), STOP_TIMEOUT);
      bot.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
      send(bot, { type: "stop" });
    });
    await this.#stopping;
    this.#stopping = undefined;
  }

  async #end(): Promise<void> {
    if (this.#ending) return;
    this.#ending = true;
    await this.#stop();
    process.exit();
  }
}

function send(bot: ChildProcess, message: ToBot): void {
  // Without a connection, it is about to end.
  if (bot.connected) bot.send({ aypa: message } satisfies Envelope<ToBot>, () => {});
}

function names(files: string[]): string {
  const [first, ...rest] = files.map((file) => relative("", file).replaceAll("\\", "/"));
  return `${paint.command(first!)}${rest.length ? ` and ${rest.length} more` : ""}`;
}

async function foldersIn(folder: string): Promise<string[]> {
  const entries = await readdir(folder, { withFileTypes: true }).catch(() => []);
  const inner = entries.filter((entry) => entry.isDirectory() && entry.name !== "node_modules" && !entry.name.startsWith("."));
  return [folder, ...(await Promise.all(inner.map(({ name }) => foldersIn(join(folder, name))))).flat()];
}
