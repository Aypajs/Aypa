import { AypaError, DiscordAPIError, GatewayError } from "../errors.js";
import type { Rest } from "../rest/rest.js";

/** What `GET /gateway/bot` returns. */
export interface GatewayInfo {
  url: string;
  /** How many connections Discord recommends. */
  shards: number;
  session_start_limit: { remaining: number; reset_after: number; max_concurrency: number };
}

/** Discord allows one identify per 5 seconds in each of `max_concurrency` groups. */
const IDENTIFY_INTERVAL = 5_000;
const INFO_LIFETIME = 5_000;

/** Connections that have to log in one after another. */
interface Group {
  waiting: Set<() => void>;
  /** When the next one may log in. */
  next: number;
  timer: NodeJS.Timeout | undefined;
}

/** Keeps the logins of all connections within Discord's limits. */
export class Logins {
  readonly #rest: Rest;
  #info: { value: Promise<GatewayInfo>; at: number } | undefined;
  #concurrency = 1;
  readonly #groups = new Map<number, Group>();

  constructor(rest: Rest) {
    this.#rest = rest;
  }

  /** Shared by connections that open together, until one of them logs in. */
  info(): Promise<GatewayInfo> {
    const now = performance.now();
    if (!this.#info || now - this.#info.at > INFO_LIFETIME) {
      const value = this.#fetch();
      this.#info = { value, at: now };
      value.catch(() => {
        if (this.#info?.value === value) this.#info = undefined;
      });
    }
    return this.#info.value;
  }

  /**
   * Calls `identify` as soon as Discord allows this connection to log in, in the order they asked.
   * Returns a function that gives up the place in the queue.
   */
  queue(shard: number, identify: () => void): () => void {
    const id = shard % this.#concurrency;
    const group = this.#groups.get(id) ?? { waiting: new Set(), next: 0, timer: undefined };
    this.#groups.set(id, group);
    group.waiting.add(identify);
    this.#advance(group);
    return () => {
      group.waiting.delete(identify);
      if (group.waiting.size) return;
      clearTimeout(group.timer);
      group.timer = undefined;
    };
  }

  #advance(group: Group): void {
    const [first] = group.waiting;
    if (!first || group.timer) return;
    const wait = group.next - performance.now();
    if (wait > 0) {
      group.timer = setTimeout(() => {
        group.timer = undefined;
        this.#advance(group);
      }, wait);
      return;
    }
    group.waiting.delete(first);
    group.next = performance.now() + IDENTIFY_INTERVAL;
    // The number of logins that are left has changed.
    this.#info = undefined;
    first();
    this.#advance(group);
  }

  async #fetch(): Promise<GatewayInfo> {
    try {
      const info = await this.#rest.get<GatewayInfo>("/gateway/bot");
      this.#concurrency = Math.max(1, info.session_start_limit.max_concurrency);
      return info;
    } catch (error) {
      if (error instanceof DiscordAPIError && error.status === 401) {
        throw new GatewayError(4004, "Discord rejected the bot token");
      }
      throw error;
    }
  }
}

/** Going over the login limit makes Discord reset the bot's token, so Aypa stops before it. */
export function loginLimitError(resetAfter: number): AypaError {
  return new AypaError(`Daily login limit reached; it resets in ${Math.ceil(resetAfter / 60_000)} minutes`);
}
