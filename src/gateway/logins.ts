import { AypaError, DiscordAPIError, GatewayError } from "../errors.js";
import { LoginQueue } from "../limits.js";
import type { ProcessLink } from "../processes/link.js";
import type { Rest } from "../rest/rest.js";

/** What `GET /gateway/bot` returns. */
export interface GatewayInfo {
  url: string;
  /** How many connections Discord recommends. */
  shards: number;
  session_start_limit: { remaining: number; reset_after: number; max_concurrency: number };
}

const INFO_LIFETIME = 5_000;

/** Keeps the logins of all connections within Discord's limits. */
export class Logins {
  readonly #rest: Rest;
  /** The queue of all processes, if there are several. */
  readonly #link: ProcessLink | undefined;
  readonly #queue = new LoginQueue();
  #info: { value: Promise<GatewayInfo>; at: number } | undefined;

  constructor(rest: Rest, link: ProcessLink | undefined) {
    this.#rest = rest;
    this.#link = link;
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

  /** Calls `identify` when it is this connection's turn. Returns a function that gives up its place. */
  queue(shard: number, identify: () => void): () => void {
    return (this.#link ?? this.#queue).add(shard, () => {
      // The number of logins that are left has changed.
      this.#info = undefined;
      identify();
    });
  }

  async #fetch(): Promise<GatewayInfo> {
    try {
      const info = await this.#rest.get<GatewayInfo>("/gateway/bot");
      this.#queue.concurrency = Math.max(1, info.session_start_limit.max_concurrency);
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
