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

/** Keeps the logins of all connections within Discord's limits. */
export class Logins {
  readonly #rest: Rest;
  #info: { value: Promise<GatewayInfo>; at: number } | undefined;
  #concurrency = 1;
  /** When the next identify of each group is allowed. */
  readonly #next = new Map<number, number>();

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

  /** Reserves the next identify for a connection. Returns how many milliseconds it has to wait. */
  reserve(shard: number): number {
    this.#info = undefined;
    const group = shard % this.#concurrency;
    const now = performance.now();
    const at = Math.max(now, this.#next.get(group) ?? 0);
    this.#next.set(group, at + IDENTIFY_INTERVAL);
    return at - now;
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
