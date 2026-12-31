import type { DatabaseSync, StatementSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { AypaError } from "../errors.js";
import { testMode } from "../test-mode.js";

let file = "data/storage.sqlite";
let current: DatabaseSync | undefined;
let depth = 0;
/** Preparing a statement takes longer than running it, so each is only prepared once. */
const statements = new Map<string, StatementSync>();

/** Where to keep everything. Default: `data/storage.sqlite` in the folder where the bot was started. Use this before anything is saved or read. */
export function storageFile(path: string): void {
  if (current) throw new AypaError("The storage is already open. Use storageFile() before everything else");
  file = path;
}

/** Closes the file. It opens again when something is saved or read. */
export function closeStorage(): void {
  process.off("exit", closeStorage);
  statements.clear();
  current?.close();
  current = undefined;
}

/** Opens the file the first time it is needed. Tests never touch it, and forget everything at the end. */
export function database(): DatabaseSync {
  if (current) return current;
  const { DatabaseSync } = sqlite();
  const inMemory = testMode.simulate !== undefined || file === ":memory:";
  const path = inMemory ? ":memory:" : resolve(file);
  if (!inMemory) mkdirSync(dirname(path), { recursive: true });
  let opened: DatabaseSync | undefined;
  try {
    opened = new DatabaseSync(path);
    // The bot may run in several processes. The first line lets them wait for each other.
    opened.exec(`
      PRAGMA busy_timeout = 5000;
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      CREATE TABLE IF NOT EXISTS saved (name TEXT NOT NULL, id TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (name, id)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS later (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, due INTEGER NOT NULL, data TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0);
      CREATE INDEX IF NOT EXISTS later_due ON later (name, due);
    `);
  } catch (error) {
    opened?.close();
    throw new AypaError(`Could not open the storage "${path}": ${(error as Error).message}`, { cause: error });
  }
  current = opened;
  process.once("exit", closeStorage);
  return opened;
}

/** A statement for the open file. Never put values into the text: each text is kept until the file is closed. */
export function prepared(sql: string): StatementSync {
  const db = database();
  let statement = statements.get(sql);
  if (!statement) statements.set(sql, (statement = db.prepare(sql)));
  return statement;
}

/** Runs several steps as one. Other processes wait until it is done, and nothing changes if it fails. */
export function together<T>(run: () => T): T {
  if (depth) return run();
  prepared("BEGIN IMMEDIATE").run();
  depth++;
  try {
    const result = run();
    prepared("COMMIT").run();
    return result;
  } catch (error) {
    try {
      prepared("ROLLBACK").run();
    } catch {
      // SQLite may have done that already.
    }
    throw error;
  } finally {
    depth--;
  }
}

/** Not every version of Node.js that Aypa supports has it. */
export function sqlite(): typeof import("node:sqlite") {
  const { emitWarning } = process;
  // Node.js 22 says that this may change, on every start of the bot.
  process.emitWarning = ((warning: string | Error, ...rest: []) => {
    if (!String(warning).includes("SQLite")) emitWarning.call(process, warning, ...rest);
  }) as typeof emitWarning;
  try {
    const found = process.getBuiltinModule?.("node:sqlite");
    if (found) return found;
  } finally {
    process.emitWarning = emitWarning;
  }
  throw new AypaError(`Saving needs Node.js 22.13 or newer. This is ${process.version}. Get the latest from https://nodejs.org`);
}

/** Finds values that would not be the same after saving, such as dates. */
export function checkValue(value: unknown, path: string): void {
  if (value === null || typeof value === "string" || typeof value === "boolean" || Number.isFinite(value)) return;
  if (Array.isArray(value)) return value.forEach((item, i) => checkValue(item, `${path}[${i}]`));
  const isPlain = typeof value === "object" && [Object.prototype, null].includes(Object.getPrototypeOf(value));
  if (!isPlain) throw new AypaError(`"${path}" cannot be saved. Use texts, numbers, true, false, null, and lists or objects of these. Save the ID of Discord's objects, and dates as date.getTime()`);
  for (const [name, item] of Object.entries(value as object)) if (item !== undefined) checkValue(item, `${path}.${name}`);
}
