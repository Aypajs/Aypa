import { AypaError } from "./errors.js";

export const DEFAULT_SECONDS = 60;
/** The longest a Node.js timer can run, which is about 24 days. */
const MAX_SECONDS = 2 ** 31 / 1000 - 1;

export interface WaitOptions<Args extends unknown[]> {
  /** How long to wait before giving up. */
  seconds?: number;
  /** Return true for what you are waiting for. Everything else is ignored. */
  filter?: (...args: Args) => boolean;
}

interface Waiter {
  /** Returns whether this was what the waiter was waiting for. */
  offer(args: unknown[]): boolean;
  cancel(): void;
}

/** Promises that are waiting for something to happen, grouped by a key. */
export class Waiters {
  readonly #waiters = new Map<string, Set<Waiter>>();

  /** Resolves with the first argument, or with undefined if it takes too long or the client closes. */
  wait<Args extends unknown[]>(key: string, { seconds = DEFAULT_SECONDS, filter }: WaitOptions<Args>): Promise<Args[0] | undefined> {
    if (!(seconds > 0 && seconds <= MAX_SECONDS)) {
      return Promise.reject(new AypaError(`"seconds" has to be between 0 and ${Math.floor(MAX_SECONDS)}, got ${seconds}`));
    }
    return new Promise((resolve, reject) => {
      const group = this.#waiters.get(key) ?? new Set();
      this.#waiters.set(key, group);
      const stop = () => {
        clearTimeout(timer);
        group.delete(waiter);
        if (!group.size && this.#waiters.get(key) === group) this.#waiters.delete(key);
      };
      const waiter: Waiter = {
        offer: (args) => {
          try {
            if (filter && !filter(...(args as Args))) return false;
            resolve(args[0]);
          } catch (error) {
            reject(error);
          }
          stop();
          return true;
        },
        cancel: () => {
          stop();
          resolve(undefined);
        },
      };
      const timer = setTimeout(waiter.cancel, seconds * 1000);
      group.add(waiter);
    });
  }

  /** Hands something to everyone who is waiting for it. */
  offer(key: string, ...args: unknown[]): void {
    for (const waiter of [...(this.#waiters.get(key) ?? [])]) waiter.offer(args);
  }

  /** Hands something to the first one who is waiting for it. Returns whether there was one. */
  claim(key: string, ...args: unknown[]): boolean {
    return [...(this.#waiters.get(key) ?? [])].some((waiter) => waiter.offer(args));
  }

  cancelAll(): void {
    for (const group of [...this.#waiters.values()]) for (const waiter of [...group]) waiter.cancel();
  }
}
