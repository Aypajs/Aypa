import { shardOf, type Shard } from "../gateway/shards.js";

/** How long to wait for the next server at the start. Servers with an outage never arrive. */
const GUILD_TIMEOUT = 5_000;

/** Knows which servers the bot is in, and when all of them have arrived after a login. */
export class Startup {
  /** Every server the bot is in. */
  readonly #guildIds = new Set<string>();
  /** The ones with an outage. */
  readonly #down = new Set<string>();
  /** Set while the connections open. */
  #starting: object | undefined;
  /** Set between Discord's READY and the arrival of the last server. */
  #loading: { ids: Set<string>; timer: NodeJS.Timeout; resolve?: () => void; reject?: (error: Error) => void } | undefined;
  /** Whether Discord sends the bot's servers, and they are kept. */
  readonly #loadsGuilds: boolean;
  readonly #onReady: () => void;

  constructor(loadsGuilds: boolean, onReady: () => void) {
    this.#loadsGuilds = loadsGuilds;
    this.#onReady = onReady;
  }

  /** Opens the connections, and resolves when the bot is ready. */
  async run(connect: () => Promise<void>): Promise<void> {
    const start = (this.#starting = {});
    try {
      await connect();
    } catch (error) {
      if (this.#starting === start) this.#finish(error as Error);
      throw error;
    } finally {
      if (this.#starting === start) this.#starting = undefined;
    }
    this.#check();
    const loading = this.#loading;
    if (loading) await new Promise<void>((resolve, reject) => Object.assign(loading, { resolve, reject }));
  }

  /** Makes `run()` fail if it is still waiting. */
  cancel(error: Error): void {
    this.#finish(error);
  }

  /** Takes over the list of servers of one connection. Returns whether a server is not in it anymore. */
  login(ids: ReadonlySet<string>, shard: Shard): (id: string) => boolean {
    // The servers of other connections are not in the list.
    const isGone = (id: string) => !ids.has(id) && shardOf(id, shard.total) === shard.id;
    for (const id of this.#guildIds) if (isGone(id)) this.#guildIds.delete(id);
    for (const id of ids) this.#guildIds.add(id);
    return isGone;
  }

  /** How many of the bot's servers each connection has. */
  countByShard(total: number): Map<number, number> {
    const counts = new Map<number, number>();
    for (const id of this.#guildIds) {
      const shard = shardOf(id, total);
      counts.set(shard, (counts.get(shard) ?? 0) + 1);
    }
    return counts;
  }

  /** Returns whether the server is new. */
  add(guildId: string): boolean {
    const added = !this.#guildIds.has(guildId);
    this.#guildIds.add(guildId);
    return added;
  }

  remove(guildId: string): void {
    this.#guildIds.delete(guildId);
    this.#down.delete(guildId);
  }

  /** Notes that a server has an outage. Returns whether that is news, and not just a server that is still loading. */
  goDown(guildId: string): boolean {
    const news = !this.#down.has(guildId) && !this.#loading?.ids.has(guildId);
    this.#down.add(guildId);
    return news;
  }

  /** Returns whether the server had an outage until now. */
  comeBack(guildId: string): boolean {
    return this.#down.delete(guildId);
  }

  /** Waits for the servers that Discord sends right after the login, then reports that the bot is ready. */
  load(guildIds: ReadonlySet<string>): void {
    clearTimeout(this.#loading?.timer);
    const ids = new Set([...(this.#loading?.ids ?? []), ...(this.#loadsGuilds ? guildIds : [])]);
    const giveUp = () => {
      ids.clear();
      this.#check();
    };
    this.#loading = { ...this.#loading, ids, timer: setTimeout(giveUp, GUILD_TIMEOUT) };
    this.#check();
  }

  arrived(guildId: string): void {
    if (!this.#loading) return;
    this.#loading.ids.delete(guildId);
    if (this.#loading.ids.size) this.#loading.timer.refresh();
    this.#check();
  }

  /** The bot is ready once every connection has logged in and all of their servers have arrived. */
  #check(): void {
    if (!this.#starting && !this.#loading?.ids.size) this.#finish();
  }

  /** Ends the wait. With an error, `run()` fails and the bot is not reported as ready. */
  #finish(error?: Error): void {
    const loading = this.#loading;
    if (!loading) return;
    this.#loading = undefined;
    clearTimeout(loading.timer);
    if (error) {
      loading.reject?.(error);
      return;
    }
    this.#onReady();
    loading.resolve?.();
  }
}
