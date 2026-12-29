import { AypaError } from "../errors.js";
import type { ProcessLink } from "../processes/link.js";
import type { Rest } from "../rest/rest.js";
import type { GatewayPacket } from "../types/index.js";
import { type DisconnectInfo, Gateway } from "./gateway.js";
import { loginLimitError, Logins } from "./logins.js";
import { checkPayload, type GatewayPayload, UPDATE_PRESENCE } from "./payload.js";
import type { Presence } from "./status.js";

/**
 * How many connections to split the bot's servers over. "auto" uses what Discord recommends, and a
 * number always opens that many. To split a bot over several processes, give every process the same
 * `total` and its own `ids`, counting from 0.
 */
export type ShardOptions = "auto" | number | { total: number; ids: readonly number[] };

/** Which part of the bot's servers a connection receives. */
export interface Shard {
  id: number;
  total: number;
}

/** One of the bot's connections to Discord. */
export interface Connection {
  /** Which connection it is, counting from 0. */
  id: number;
  /** "connecting" until the first login, and "reconnecting" after it was lost. */
  state: "connecting" | "ready" | "reconnecting";
  /** Milliseconds until Discord answered last. Undefined while there is no connection. */
  latency: number | undefined;
  /** How many of the bot's servers it covers. */
  guildCount: number;
}

/** The connection that a server belongs to. */
export interface GuildShard extends Omit<Connection, "guildCount"> {
  /**
   * Sends something to Discord over this connection, for what Aypa has no method for. It waits its turn if the bot
   * sends a lot, and resolves when it was sent. Discord's answer arrives as a `raw` event. Fails while the bot is
   * not connected, and if Discord would close the connection because of it.
   */
  send<Op extends number>(payload: GatewayPayload<Op>): Promise<void>;
}

export interface ShardHandlers {
  dispatch(packet: GatewayPacket, shard: Shard): void;
  disconnect(info: DisconnectInfo): void;
  error(error: Error): void;
}

/** Which connection receives a server's events. */
export function shardOf(guildId: string, total: number): number {
  return Number((BigInt(guildId) >> 22n) % BigInt(total));
}

/** Runs all of the bot's gateway connections as if they were one. */
export class Shards {
  readonly #token: string;
  readonly #intents: number;
  readonly #options: ShardOptions;
  readonly #compress: boolean;
  readonly #logins: Logins;
  readonly #link: ProcessLink | undefined;
  readonly #handlers: ShardHandlers;
  #gateways: Gateway[] = [];
  #presence: Presence | undefined;
  /** Set while the connections are open or opening. */
  #run: { connecting: boolean; error?: Error } | undefined;

  constructor(token: string, intents: number, options: ShardOptions, compress: boolean, rest: Rest, link: ProcessLink | undefined, handlers: ShardHandlers) {
    validate(options);
    if (link && typeof options === "object") throw new AypaError('startProcesses() divides the connections, so "shards" can only be "auto" or a number');
    this.#token = token;
    this.#intents = intents;
    this.#options = options;
    this.#compress = compress;
    this.#logins = new Logins(rest, link);
    this.#link = link;
    this.#handlers = handlers;
  }

  get running(): boolean {
    return this.#run !== undefined;
  }

  /** Resolves when every connection is ready. If one cannot log in, all of them are closed. */
  async connect(): Promise<void> {
    const run: { connecting: boolean; error?: Error } = { connecting: true };
    this.#run = run;
    try {
      const info = await this.#logins.info();
      const { shards, session_start_limit: limit } = info;
      if (this.#run !== run) throw new AypaError("The client was closed before it was ready");
      const { total, ids } = this.#link && typeof this.#options !== "object" ? await this.#link.plan(this.#options, info) : split(this.#options, shards);
      if (this.#run !== run) throw new AypaError("The client was closed before it was ready");
      if (limit.remaining < ids.length) throw loginLimitError(limit.reset_after);

      // Discord lets one connection of each group log in at a time.
      const groups = new Map<number, Gateway[]>();
      this.#gateways = ids.map((id) => {
        const gateway = this.#create({ id, total }, run);
        const group = id % Math.max(1, limit.max_concurrency);
        groups.set(group, [...(groups.get(group) ?? []), gateway]);
        return gateway;
      });
      await Promise.all(
        [...groups.values()].map(async (gateways) => {
          for (const gateway of gateways) await gateway.connect();
        }),
      );
      run.connecting = false;
    } catch (error) {
      if (this.#run === run) this.close();
      throw run.error ?? error;
    }
  }

  close(): void {
    this.#run = undefined;
    for (const gateway of this.#gateways.splice(0)) gateway.close();
  }

  list(): Omit<Connection, "guildCount">[] {
    return this.#gateways.map(({ shard, state, latency }) => ({ id: shard.id, state, latency }));
  }

  /** How many connections the bot has, over all processes. */
  get total(): number {
    return this.#gateways[0]?.shard.total ?? 1;
  }

  setPresence(presence: Presence): void {
    this.#presence = presence;
    for (const gateway of this.#gateways) gateway.setPresence(presence);
  }

  /** Sends a request about a server over the connection that has it. See `Gateway.request()`. */
  request(guildId: string, op: number, d: unknown): Promise<boolean> {
    return this.#find(guildId).request(op, d);
  }

  /** The connection of a server. */
  of(guildId: string): GuildShard {
    const { shard, state, latency } = this.#find(guildId);
    return {
      id: shard.id,
      state,
      latency,
      send: async (payload) => {
        checkPayload(payload);
        // Looked up again, because the bot may have connected anew since.
        const gateway = this.#find(guildId);
        // Discord ignores status changes that come too fast and forgets them after a reconnect, which this takes care of.
        if (payload.op === UPDATE_PRESENCE) return gateway.setPresence(payload.d as Presence);
        if (!(await gateway.request(payload.op, payload.d))) throw new AypaError("The connection to Discord was lost before this was sent");
      },
    };
  }

  #find(guildId: string): Gateway {
    const gateway = this.#gateways.find(({ shard }) => shardOf(guildId, shard.total) === shard.id);
    if (!gateway) throw new AypaError("The bot is not connected to Discord");
    return gateway;
  }

  #create(shard: Shard, run: { connecting: boolean; error?: Error }): Gateway {
    let final: DisconnectInfo | undefined;
    const gateway = new Gateway(this.#token, this.#intents, shard, this.#logins, this.#compress, {
      dispatch: (packet) => this.#handlers.dispatch(packet, shard),
      disconnect: (info) => {
        if (info.reconnecting) this.#handlers.disconnect(info);
        else final = info;
      },
      // One connection failed for good, and a bot that is missing some of its servers is no use.
      error: (error) => {
        run.error = error;
        this.close();
        // connect() reports the error while it is still running.
        if (run.connecting) return;
        this.#handlers.disconnect(final!);
        this.#handlers.error(error);
      },
    });
    if (this.#presence) gateway.setPresence(this.#presence);
    return gateway;
  }
}

function split(options: ShardOptions, recommended: number): { total: number; ids: readonly number[] } {
  if (typeof options === "object") return options;
  const total = options === "auto" ? Math.max(1, recommended) : options;
  return { total, ids: Array.from({ length: total }, (_, id) => id) };
}

function validate(options: ShardOptions): void {
  if (options === "auto") return;
  const { total, ids } = typeof options === "object" ? options : { total: options, ids: [0] };
  const valid =
    Number.isInteger(total) &&
    total > 0 &&
    Array.isArray(ids) &&
    ids.length > 0 &&
    new Set(ids).size === ids.length &&
    ids.every((id) => Number.isInteger(id) && id >= 0 && id < total);
  if (!valid) {
    throw new AypaError('"shards" has to be "auto", a whole number, or { total, ids } with each ID from 0 to total - 1');
  }
}
