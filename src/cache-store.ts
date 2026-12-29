import type { Client } from "./client.js";
import { AypaError } from "./errors.js";
import { testMode } from "./test-mode.js";

/** Milliseconds until Aypa goes on without an answer. */
const PATIENCE = 2000;
/** Milliseconds between two errors, so that a store that is down does not fill the log. */
const REPORT_EVERY = 60_000;
const DAY = 86_400;

type Later<T> = T | Promise<T>;

/** A place outside of the bot for members and messages, such as Redis or a file. The functions can be async. */
export interface CacheStore {
  /** What was saved under this key, or nothing if there is nothing, or it is too old. */
  get(key: string): Later<string | null | undefined>;
  /** Saves a text, and forgets it after this many seconds. */
  set(key: string, value: string, seconds: number): unknown;
  /** Forgets what was saved under this key. */
  delete(key: string): unknown;
}

/** Talks to the bot's own store. What belongs to the same key happens in order, however long the store takes. */
export class StoreQueue {
  readonly #client: Client;
  readonly #store: CacheStore;
  readonly #seconds: number;
  /** The last thing that is still going on, by key. */
  readonly #running = new Map<string, Promise<unknown>>();
  #reportedAt = -Infinity;

  constructor(client: Client, store: CacheStore, days: number) {
    const missing = (["get", "set", "delete"] as const).filter((name) => typeof store?.[name] !== "function");
    if (missing.length) throw new AypaError(`"cache.store" needs the functions get, set and delete. Missing: ${missing.join(", ")}`);
    if (!(days > 0 && days < Infinity)) throw new AypaError(`"cache.storeDays" has to be a number above 0, got ${days}`);
    this.#client = client;
    // Tests must not change what the real bot remembers.
    this.#store = testMode.simulate ? inMemory() : store;
    this.#seconds = days * DAY;
  }

  /** Whether something with this key is still going on. */
  busy(key: string): boolean {
    return this.#running.has(key);
  }

  /** Runs after everything before it with the same key. Never fails. */
  run<T>(key: string, job: () => Promise<T>): Promise<T | undefined> {
    const mine = (this.#running.get(key) ?? Promise.resolve()).then(job).catch((error: unknown) => void this.#report(error));
    this.#running.set(key, mine);
    void mine.then(() => {
      if (this.#running.get(key) === mine) this.#running.delete(key);
    });
    return mine;
  }

  /** Resolves with what `read` finds. What comes next for this key also waits for `finish`. */
  take<T>(key: string, read: () => Promise<T | undefined>, finish: (found: T | undefined) => Promise<void>): Promise<T | undefined> {
    return new Promise((resolve) => {
      void this.run(key, async () => {
        let found: T | undefined;
        try {
          found = await read();
        } finally {
          resolve(found);
        }
        await finish(found);
      });
    });
  }

  /** Use this inside of `run()`. */
  async read<T>(key: string): Promise<T | undefined> {
    const text = await this.#ask(() => this.#store.get(key));
    if (typeof text !== "string") return undefined;
    try {
      return JSON.parse(text) as T;
    } catch (error) {
      this.#report(error);
      return undefined;
    }
  }

  /** Use this inside of `run()`. `since` is when the time until it is forgotten started. */
  async write(key: string, value: object, since = Date.now()): Promise<void> {
    const seconds = Math.ceil(this.#seconds - (Date.now() - since) / 1000);
    if (seconds > 0) await this.#ask(() => this.#store.set(key, JSON.stringify(value), seconds));
  }

  /** Use this inside of `run()`. */
  async forget(key: string): Promise<void> {
    await this.#ask(() => this.#store.delete(key));
  }

  /** Undefined if the store fails or takes too long. The bot has to go on without it. */
  async #ask<T>(question: () => T | Promise<T>): Promise<T | undefined> {
    let timer: NodeJS.Timeout | undefined;
    try {
      const answer = question();
      if (typeof (answer as Promise<T> | undefined)?.then !== "function") return answer;
      const late = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new AypaError(`no answer after ${PATIENCE / 1000} seconds`)), PATIENCE);
      });
      return await Promise.race([answer, late]);
    } catch (error) {
      this.#report(error);
      return undefined;
    } finally {
      clearTimeout(timer);
    }
  }

  #report(cause: unknown): void {
    if (Date.now() - this.#reportedAt < REPORT_EVERY) return;
    this.#reportedAt = Date.now();
    const error = new AypaError(`"cache.store" failed, so some old members and messages are missing: ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
    // The bot works without the store, so this should not stop it.
    if (this.#client.listenerCount("error")) this.#client.emit("error", error);
    else process.emitWarning(error);
  }
}

function inMemory(): CacheStore {
  const values = new Map<string, string>();
  return { get: (key) => values.get(key), set: (key, value) => values.set(key, value), delete: (key) => values.delete(key) };
}
