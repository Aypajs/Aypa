import type { Client } from "../client.js";
import { AypaError, GatewayError, toError } from "../errors.js";
import type { GatewayInfo } from "../gateway/logins.js";
import { type Assignment, type Envelope, type FromProcess, open, PROCESS_ID, STOP_TIMEOUT, type ToProcess } from "./messages.js";

type Answerer = (name: string, data: unknown) => Promise<unknown>;

let current: ProcessLink | undefined;

/** The connection to `startProcesses()`, for the first client of a process that it started. */
export function linkProcess(client: Client): ProcessLink | undefined {
  const id = process.env[PROCESS_ID];
  if (id === undefined || !process.send) return undefined;
  // Programs that the bot starts are not a part of it.
  delete process.env[PROCESS_ID];
  return (current = new ProcessLink(Number(id), client));
}

/** Whether `startProcesses()` started this process. */
export function isLinked(): boolean {
  return current !== undefined || process.env[PROCESS_ID] !== undefined;
}

/** How a process of the bot talks to the one that started it. */
export class ProcessLink {
  readonly id: number;
  /** How many processes there are. Known once the bot connects. */
  count = 1;
  answerer: Answerer | undefined;
  onBlocked: ((ms: number) => void) | undefined;
  readonly #client: Client;
  /** Everything that waits for a reply keeps the process running. */
  #waiting = 0;
  #planned: ((assignment: Assignment) => void) | undefined;
  readonly #logins = new Map<number, () => void>();
  readonly #requests: (() => void)[] = [];
  readonly #asked = new Map<number, { resolve(values: unknown[]): void; reject(error: Error): void }>();
  #lastId = 0;
  /** Whether the bot is already closing itself. */
  #stopping = false;

  constructor(id: number, client: Client) {
    this.id = id;
    this.#client = client;
    process.on("message", (message) => {
      const received = open<ToProcess>(message);
      if (received) this.#receive(received);
    });
    // The bot decides when its process ends, not this listener.
    process.channel?.unref();
    // Nobody would restart or stop this process anymore, and its connections would soon be open twice.
    process.once("disconnect", () => this.#stop());
    for (const [signal, code] of [["SIGINT", 130], ["SIGTERM", 143]] as const) {
      // First in line, because listeners added with once() are gone after their turn.
      process.prependListener(signal, () => {
        if (this.#stopping) return;
        this.#stopping = true;
        if (process.listenerCount(signal) === 1) this.#quit(code);
      });
    }
  }

  /** Asks which connections to open. */
  async plan(shards: number | "auto", info: GatewayInfo): Promise<Assignment> {
    const { max_concurrency: concurrency, remaining, reset_after: resetAfter } = info.session_start_limit;
    const assignment = await this.#wait<Assignment>((resolve) => {
      this.#planned = resolve;
      this.#send({ type: "plan", shards, recommended: info.shards, concurrency, remaining, resetAfter });
    });
    this.count = assignment.count;
    return assignment;
  }

  /** Works like `LoginQueue.add()`, for all processes. */
  add(shard: number, login: () => void): () => void {
    this.#logins.set(shard, login);
    this.#send({ type: "login", shard });
    return () => {
      if (this.#logins.delete(shard)) this.#send({ type: "leaveQueue", shard });
    };
  }

  /** Resolves when the bot may send another request to Discord. */
  request(): Promise<void> {
    return this.#wait((resolve) => {
      this.#requests.push(resolve);
      this.#send({ type: "request" });
    });
  }

  blocked(ms: number): void {
    this.#send({ type: "blocked", ms });
  }

  ready(): void {
    this.#send({ type: "ready" });
  }

  /** Resolves when it was sent, because the error may end this process right away. */
  failed(error: unknown): Promise<void> {
    return new Promise((resolve) => {
      this.#send({ type: "failed", message: toError(error).message, final: error instanceof GatewayError }, resolve);
    });
  }

  restart(): void {
    this.#send({ type: "restart" });
  }

  ask(name: string, data: unknown, seconds: number, guildId?: string): Promise<unknown[]> {
    const id = ++this.#lastId;
    return this.#wait<unknown[]>((resolve, reject) => {
      this.#send({ type: "ask", id, name, data, guildId, seconds });
      this.#asked.set(id, { resolve, reject });
    });
  }

  #receive(message: ToProcess): void {
    switch (message.type) {
      case "connections":
        this.#planned?.(message);
        break;
      case "login": {
        const login = this.#logins.get(message.shard);
        this.#logins.delete(message.shard);
        login?.();
        break;
      }
      case "request":
        this.#requests.shift()?.();
        break;
      case "blocked":
        this.onBlocked?.(message.ms);
        break;
      case "question":
        void this.#answer(message.id, message.name, message.data);
        break;
      case "answers":
        this.#asked.get(message.id)?.resolve(message.values);
        this.#asked.delete(message.id);
        break;
      case "noAnswers":
        this.#asked.get(message.id)?.reject(new AypaError(message.message));
        this.#asked.delete(message.id);
        break;
      case "stop":
        this.#stop();
        break;
    }
  }

  async #answer(id: number, name: string, data: unknown): Promise<void> {
    try {
      this.#send({ type: "answer", id, value: await this.answerer!(name, data) });
    } catch (error) {
      this.#send({ type: "noAnswer", id, message: toError(error).message });
    }
  }

  /** Lets the bot clean up the way it does when it is stopped from outside. Windows has no signal for that. */
  #stop(): void {
    // The bot may be stuck.
    setTimeout(() => process.exit(1), STOP_TIMEOUT).unref();
    if (this.#stopping) return;
    const signal = (["SIGTERM", "SIGINT"] as const).find((name) => process.listenerCount(name) > 1);
    if (signal) process.emit(signal, signal);
    else this.#quit(0);
  }

  #quit(code: number): void {
    this.#client.close();
    process.exit(code);
  }

  async #wait<T>(start: (resolve: (value: T) => void, reject: (error: Error) => void) => void): Promise<T> {
    if (!this.#waiting++) process.channel?.ref();
    try {
      return await new Promise(start);
    } finally {
      if (!--this.#waiting) process.channel?.unref();
    }
  }

  #send(message: FromProcess, done = () => {}): void {
    // Without a connection, this process is about to end.
    if (process.connected) process.send!({ aypa: message } satisfies Envelope<FromProcess>, undefined, undefined, () => done());
    else done();
  }
}
