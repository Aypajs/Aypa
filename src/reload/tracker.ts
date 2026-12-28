import { statSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** Aypa's own files, which never change while the bot runs. */
const OWN_FOLDER = new URL("..", import.meta.url).href;

/**
 * Knows which of the bot's files import each other and which have changed. Node.js keeps every file it
 * has loaded, so changed ones, and those that import them, get a new address: `ping.js?v=2`.
 */
export class Tracker {
  /** What each file looked like when it was loaded. */
  readonly #known = new Map<string, string>();
  readonly #importers = new Map<string, Set<string>>();
  readonly #versions = new Map<string, number>();
  /** Files that Node.js cannot load a second time. */
  readonly #fixed = new Set<string>();
  #round = 0;
  /** Only set while files are loaded again: what they look like now, and which ones changed. */
  #current: { seen: Map<string, string>; changed: string[] } | undefined;

  /** Notes that a file is imported. Returns its current address. */
  resolve(url: string, parent: string | undefined, format: string | null | undefined): string {
    if (!isBotFile(url)) return url;
    if (parent !== undefined) {
      const importer = parent.split("?")[0]!;
      if (isBotFile(importer)) {
        const importers = this.#importers.get(url);
        if (importers) importers.add(importer);
        else this.#importers.set(url, new Set([importer]));
      }
    }
    if (!format || format.startsWith("commonjs")) this.#fixed.add(url);
    const isNew = !this.#known.has(url);
    if (this.#current) {
      const { seen, changed } = this.#current;
      if (!seen.has(url) && (isNew || changed.includes(url))) seen.set(url, look(url));
      // It may have failed the last time, and Node.js remembers that too.
      if (isNew) this.#versions.set(url, this.#round);
    } else if (isNew) this.#known.set(url, look(url));
    const version = this.#versions.get(url);
    return version === undefined ? url : `${url}?v=${version}`;
  }

  /**
   * Finds what has changed. `outdated` has to be loaded again, and `restart` changed too, but is used by
   * files that only run once. `roots` are the files that can be loaded again. Ends with `finish()`.
   */
  start(roots: ReadonlySet<string>): { outdated: Set<string>; restart: string[] } {
    const outdated = new Set<string>();
    const restart: string[] = [];
    const changed: string[] = [];
    for (const [url, before] of this.#known) {
      if (look(url) === before) continue;
      const users = this.#usersOf(url);
      const stuck = [...users].some((user) => this.#fixed.has(user) || (!roots.has(user) && !this.#importers.get(user)?.size));
      if (stuck) restart.push(fileURLToPath(url));
      else {
        changed.push(url);
        for (const user of users) outdated.add(user);
      }
    }
    this.#round++;
    for (const url of outdated) this.#versions.set(url, this.#round);
    this.#current = { seen: new Map(), changed };
    return { outdated, restart };
  }

  /** With `worked: false`, the old files are still in use, so the changes count as new the next time. */
  finish(worked: boolean): void {
    const { seen, changed } = this.#current!;
    this.#current = undefined;
    if (!worked) return;
    for (const url of changed) {
      const now = seen.get(url) ?? look(url);
      if (now) this.#known.set(url, now);
      else this.#known.delete(url);
    }
    for (const [url, now] of seen) this.#known.set(url, now);
  }

  /** A file and everything that imports it, directly or not. Files that are gone import nothing anymore. */
  #usersOf(url: string): Set<string> {
    const users = new Set([url]);
    // A set also visits what is added on the way.
    for (const user of users) {
      for (const importer of this.#importers.get(user) ?? []) if (look(importer)) users.add(importer);
    }
    return users;
  }
}

function isBotFile(url: string): boolean {
  return url.startsWith("file:") && !url.includes("?") && !url.includes("/node_modules/") && !url.startsWith(OWN_FOLDER);
}

/** Something that changes whenever the file does. Empty if it is gone. */
function look(url: string): string {
  const stats = statSync(fileURLToPath(url), { throwIfNoEntry: false });
  return stats ? `${stats.mtimeMs} ${stats.size}` : "";
}
