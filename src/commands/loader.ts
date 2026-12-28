import type { EventEmitter } from "node:events";
import type { Client } from "../client.js";
import { AypaError, toError } from "../errors.js";
import { reloading } from "../reload/state.js";
import type { Setup } from "./folder.js";

/** What `client.reload()` did. */
export interface ReloadResult {
  /** The files from `client.load()` that were loaded again, are new, or are gone. */
  files: string[];
  /** Changed files that need a restart, because the bot only uses them once, such as `bot.js`. */
  restart: string[];
  /**
   * Why the changed commands could not be synced. The bot uses the new files anyway, and the next
   * `reload()` tries to sync again.
   */
  syncError?: Error;
}

/** A file that a client loaded, and what it added to the client. */
interface LoadedFile {
  client: Client;
  path: string;
  /** The names of its commands, buttons, forms and tasks, in the order of `client.registrations`. */
  names: string[][];
  listeners: [name: string, listener: (...args: any[]) => void][];
}

/** Only filled if the bot can reload. */
const folders: { client: Client; root: string }[] = [];
let loaded: LoadedFile[] = [];
/** Those whose commands changed since they were synced. */
const unsynced = new Set<Client>();
let loading: Promise<unknown> = Promise.resolve();
let current: Promise<ReloadResult> | undefined;

/** Runs the default export of every file in a folder and its subfolders, in alphabetical order. */
export function loadFolder(client: Client, folder: string | URL): Promise<void> {
  const work = load(client, folder);
  // Reloading waits for this. Whoever called load() gets the error.
  loading = Promise.allSettled([loading, work]);
  return work;
}

async function load(client: Client, folder: string | URL): Promise<void> {
  // Imported here, so that the package also loads where there is no file system.
  const [{ resolve }, { fileURLToPath }] = await Promise.all([import("node:path"), import("node:url")]);
  const root = typeof folder === "string" ? resolve(folder) : fileURLToPath(folder);
  const paths = await filesIn(root);
  if (!paths.length) throw new AypaError(`There are no files to load in "${root}"`);
  if (reloading.tracker) folders.push({ client, root });
  for (const path of paths) {
    const file = emptyFile(client, path);
    await setUp(file, await read(path));
    if (reloading.tracker) loaded.push(file);
  }
}

/** Loads all files again that have changed, for all clients. Either all of them work, or nothing changes. */
export function reloadFiles(): Promise<ReloadResult> {
  // Whoever asks while it runs may have made another change since.
  const work = Promise.allSettled([loading, current]).then(reload);
  current = work;
  return work;
}

async function reload(): Promise<ReloadResult> {
  const { tracker, problem } = reloading;
  if (!tracker) throw new AypaError(problem ?? "Start the bot with `aypa dev`, or with `node --import aypa/reload`, to reload files");
  const { pathToFileURL } = await import("node:url");
  const urlOf = ({ path }: { path: string }) => pathToFileURL(path).href;

  const wanted = (await Promise.all(folders.map(async ({ client, root }) => (await filesIn(root)).map((path) => emptyFile(client, path))))).flat();
  const same = (a: LoadedFile) => (b: LoadedFile) => a.client === b.client && a.path === b.path;
  const gone = loaded.filter((file) => !wanted.some(same(file)));
  const { outdated, restart } = tracker.start(new Set([...wanted, ...loaded].map(urlOf)));
  const next = wanted.filter((file) => outdated.has(urlOf(file)) || !loaded.some(same(file)));
  const old = [...gone, ...loaded.filter((file) => next.some(same(file)))];
  let undo = () => {};
  try {
    const contents = [];
    for (const { path } of next) contents.push(await read(path));

    const clients = [...new Set([...old, ...next].map(({ client }) => client))];
    const before = clients.map((client) => client.registrations.map((names) => new Map(names)));
    const published = clients.map((client) => JSON.stringify(client.commandBodies()));
    undo = () => {
      for (const file of next) stopListening(file);
      clients.forEach((client, i) => {
        client.registrations.forEach((names, j) => refill(names, before[i]![j]!));
        client.refreshTasks();
      });
    };
    for (const { client, names } of old) names.forEach((list, i) => list.forEach((name) => client.registrations[i]!.delete(name)));
    for (const [i, file] of next.entries()) await setUp(file, contents[i]!);
    for (const file of old) stopListening(file);
    clients.forEach((client, i) => {
      client.registrations.forEach((names, j) => refill(names, inOrder(names, before[i]![j]!)));
      client.refreshTasks();
    });
    loaded = [...loaded.filter((file) => !old.includes(file)), ...next];
    tracker.finish(true);
    clients.forEach((client, i) => {
      if (JSON.stringify(client.commandBodies()) !== published[i]) unsynced.add(client);
    });
  } catch (error) {
    undo();
    tracker.finish(false);
    throw error;
  }
  const result: ReloadResult = { files: [...new Set([...next, ...gone].map(({ path }) => path))], restart };
  try {
    for (const client of unsynced) {
      await client.syncAgain();
      unsynced.delete(client);
    }
  } catch (error) {
    result.syncError = toError(error);
  }
  return result;
}

/** Adds everything in a file to the client, and remembers what that was. */
async function setUp(file: LoadedFile, setups: Setup[]): Promise<void> {
  const { client, path, listeners } = file;
  const before = client.registrations.map((names) => new Set(names.keys()));
  const emitter = client as unknown as EventEmitter;
  const listening = (name: string, listener: () => void) => void listeners.push([name, listener]);
  emitter.on("newListener", listening);
  try {
    for (const setup of setups) await setup(client);
  } catch (error) {
    throw loadError(path, error);
  } finally {
    emitter.off("newListener", listening);
  }
  file.names = client.registrations.map((names, i) => [...names.keys()].filter((name) => !before[i]!.has(name)));
}

function stopListening({ client, listeners }: LoadedFile): void {
  for (const [name, listener] of listeners) (client as unknown as EventEmitter).off(name, listener);
}

async function read(path: string): Promise<Setup[]> {
  const { pathToFileURL } = await import("node:url");
  try {
    let { default: content } = (await import(pathToFileURL(path).href)) as { default?: unknown };
    // CommonJS files that were compiled from TypeScript have their default export one level deeper.
    if (typeof content === "object" && content && "default" in content) content = content.default;
    const setups: unknown[] = Array.isArray(content) ? content : [content];
    if (setups.every((setup) => typeof setup === "function")) return setups as Setup[];
    throw new AypaError("the default export has to be a command(), an event(), a function that takes the client, or a list of these");
  } catch (error) {
    throw loadError(path, error);
  }
}

function loadError(path: string, error: unknown): AypaError {
  return new AypaError(`Could not load "${path}": ${error instanceof Error ? error.message : String(error)}`, { cause: error });
}

async function filesIn(root: string): Promise<string[]> {
  const [{ readdir }, { join }] = await Promise.all([import("node:fs/promises"), import("node:path")]);
  const names = new Set(await readdir(root, { recursive: true }));
  // TypeScript may put the compiled file right next to the source.
  const files = [...names].filter((name) => isCode(name) && !(name.endsWith("ts") && names.has(name.replace(/ts$/, "js")))).sort();
  return files.map((name) => join(root, name));
}

/** Leaves out type declarations, and everything whose own name or folder starts with "_". */
function isCode(name: string): boolean {
  return /\.[cm]?[jt]s$/.test(name) && !/\.d\.[cm]?ts$/.test(name) && !/(^|[\\/])_/.test(name);
}

function emptyFile(client: Client, path: string): LoadedFile {
  return { client, path, names: [], listeners: [] };
}

/** The entries of a map in the order they had before, so that a help command stays the same. New ones are last. */
function inOrder(names: Map<string, unknown>, before: Map<string, unknown>): Map<string, unknown> {
  const order = [...before.keys(), ...names.keys()].filter((name) => names.has(name));
  return new Map(order.map((name) => [name, names.get(name)]));
}

function refill(names: Map<string, unknown>, entries: Map<string, unknown>): void {
  names.clear();
  for (const [name, value] of entries) names.set(name, value);
}
