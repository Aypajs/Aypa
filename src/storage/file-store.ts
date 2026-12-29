import type { DatabaseSync, StatementSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { CacheStore } from "../cache-store.js";
import { AypaError } from "../errors.js";
import { sqlite } from "./database.js";

const CLEAN_EVERY = 3_600_000;

interface OpenFile {
  db: DatabaseSync;
  get: StatementSync;
  set: StatementSync;
  delete: StatementSync;
}

/** What `cacheFile()` returns. */
export interface CacheFile extends CacheStore {
  /** Writes what is left and closes the file. This also happens when the bot stops. */
  close(): void;
}

/**
 * Keeps members and messages in a file, so that the bot still knows them after a restart:
 * `cache: { messages: 100, store: cacheFile() }`. Use another file for each bot.
 */
export function cacheFile(path = "data/cache.sqlite"): CacheFile {
  // An old version of Node.js should be noticed at the start, and not at the first message.
  const { DatabaseSync } = sqlite();
  let file: OpenFile | undefined;
  let cleanedAt = 0;
  /** What is not in the file yet. Many changes at once are much faster than one by one. */
  const waiting = new Map<string, { value: string; until: number } | null>();

  const open = (): OpenFile => {
    if (file) return file;
    const full = path === ":memory:" ? path : resolve(path);
    let db: DatabaseSync | undefined;
    try {
      if (full !== ":memory:") mkdirSync(dirname(full), { recursive: true });
      db = new DatabaseSync(full);
      db.exec(`
        PRAGMA busy_timeout = 5000;
        PRAGMA journal_mode = WAL;
        PRAGMA synchronous = NORMAL;
        PRAGMA secure_delete = ON;
        CREATE TABLE IF NOT EXISTS cache (key TEXT PRIMARY KEY, value TEXT NOT NULL, until INTEGER NOT NULL) WITHOUT ROWID;
        CREATE INDEX IF NOT EXISTS cache_until ON cache (until);
      `);
      file = {
        db,
        get: db.prepare("SELECT value FROM cache WHERE key = ? AND until > ?"),
        set: db.prepare("INSERT OR REPLACE INTO cache (key, value, until) VALUES (?, ?, ?)"),
        delete: db.prepare("DELETE FROM cache WHERE key = ?"),
      };
    } catch (error) {
      db?.close();
      throw new AypaError(`Could not open "${full}": ${(error as Error).message}`, { cause: error });
    }
    process.once("exit", close);
    return file;
  };

  const flush = (): void => {
    if (!waiting.size) return;
    let db: DatabaseSync | undefined;
    try {
      const { db: opened, set, delete: remove } = open();
      opened.exec("BEGIN IMMEDIATE");
      db = opened;
      for (const [key, entry] of waiting) {
        if (entry) set.run(key, entry.value, entry.until);
        else remove.run(key);
      }
      if (Date.now() - cleanedAt > CLEAN_EVERY) {
        cleanedAt = Date.now();
        db.prepare("DELETE FROM cache WHERE until <= ?").run(cleanedAt);
      }
      db.exec("COMMIT");
    } catch (error) {
      try {
        db?.exec("ROLLBACK");
      } catch {
        // SQLite may have done that already.
      }
      throw error;
    } finally {
      // Also after an error. Otherwise a file that cannot be written would fill the memory.
      waiting.clear();
    }
  };

  let next: Promise<void> | undefined;
  /** Resolves when it is in the file, so that Aypa hears about errors. */
  const save = (key: string, entry: { value: string; until: number } | null): Promise<void> => {
    waiting.set(key, entry);
    return (next ??= new Promise((done, failed) => {
      setImmediate(() => {
        next = undefined;
        try {
          flush();
          done();
        } catch (error) {
          failed(error as Error);
        }
      });
    }));
  };

  const close = (): void => {
    process.off("exit", close);
    try {
      flush();
    } finally {
      file?.db.close();
      file = undefined;
    }
  };

  return {
    get(key) {
      const entry = waiting.get(key);
      if (entry !== undefined) return entry?.value;
      return open().get.get(key, Date.now())?.value as string | undefined;
    },
    set: (key, value, seconds) => save(key, { value, until: Date.now() + seconds * 1000 }),
    delete: (key) => save(key, null),
    close,
  };
}
