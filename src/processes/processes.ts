import { AypaError, toError } from "../errors.js";
import type { ProcessLink } from "./link.js";

export interface AskProcessesOptions {
  /** How long to wait for the answers. Processes that are still starting answer once they are ready. Default: 10. */
  seconds?: number;
}

/** The processes a bot runs in, see `startProcesses()`. Works the same in a bot with only one. */
export class Processes {
  readonly #link: ProcessLink | undefined;
  readonly #answers = new Map<string, (data: never) => unknown>();

  /** @internal */
  constructor(link: ProcessLink | undefined) {
    this.#link = link;
    if (link) link.answerer = (name, data) => this.#answer(name, data);
  }

  /** Which process this is, counting from 0. */
  get id(): number {
    return this.#link?.id ?? 0;
  }

  /** How many processes there are. Known once the bot is ready. */
  get count(): number {
    return this.#link?.count ?? 1;
  }

  /** Whether this is the first process. True in exactly one of them, for things that have to happen once. */
  get first(): boolean {
    return this.id === 0;
  }

  /**
   * Sets what this process says when one of them asks for `name`. Answers can be anything that
   * `structuredClone()` can copy, so send IDs and texts instead of Aypa's objects.
   */
  answer<T = undefined>(name: string, handler: (data: T) => unknown): this {
    if (this.#answers.has(name)) throw new AypaError(`There already is an answer for "${name}"`);
    this.#answers.set(name, handler);
    return this;
  }

  /**
   * Asks all processes, including this one, and resolves with their answers in the order of the
   * processes. Fails if one of them has no answer.
   */
  async ask<T = unknown>(name: string, data?: unknown, { seconds = 10 }: AskProcessesOptions = {}): Promise<T[]> {
    checkSeconds(seconds);
    if (this.#link) return (await this.#link.ask(name, data, seconds)) as T[];
    return [(await this.#askSelf(name, data, seconds)) as T];
  }

  /** Asks only the process that has this server. */
  async askGuild<T = unknown>(guildId: string, name: string, data?: unknown, { seconds = 10 }: AskProcessesOptions = {}): Promise<T> {
    checkSeconds(seconds);
    if (!/^\d+$/.test(guildId)) throw new AypaError(`"${guildId}" is not a server ID`);
    if (this.#link) return (await this.#link.ask(name, data, seconds, guildId))[0] as T;
    return (await this.#askSelf(name, data, seconds)) as T;
  }

  /**
   * Restarts all processes one after another, for example after an update. This includes the one that
   * calls it. Only works in bots that were started with `startProcesses()`.
   */
  restart(): void {
    if (!this.#link) throw new AypaError("Only bots that were started with startProcesses() can restart themselves");
    this.#link.restart();
  }

  async #answer(name: string, data: unknown): Promise<unknown> {
    const handler = this.#answers.get(name);
    if (!handler) throw new AypaError("it has no answer for that. Add one with client.processes.answer()");
    return handler(data as never);
  }

  /** Copies everything and gives up as with several processes, so that a bot can grow without surprises. */
  async #askSelf(name: string, data: unknown, seconds: number): Promise<unknown> {
    const copy = structuredClone(data);
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new AypaError(noAnswer(name, 0, `it took longer than ${seconds} seconds`))), seconds * 1000);
    });
    const answer = this.#answer(name, copy)
      .then((value) => structuredClone(value))
      .catch((error: unknown) => {
        throw new AypaError(noAnswer(name, 0, toError(error).message));
      });
    try {
      return await Promise.race([answer, late]);
    } finally {
      clearTimeout(timer);
    }
  }
}

/** Why there is no answer. */
export function noAnswer(name: string, process: number, reason: string): string {
  return `Process ${process} did not answer "${name}": ${reason}`;
}

function checkSeconds(seconds: number): void {
  if (!(seconds > 0 && seconds <= 86_400)) throw new AypaError(`"seconds" has to be above 0 and at most a day, got ${seconds}`);
}
