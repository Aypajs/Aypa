import type { Client, ClientOptions } from "../client.js";
import { Commands } from "../commands/registry.js";
import { checkAccess, findTyped, readOptions, typedInteraction } from "../commands/typed.js";
import { AypaError, DiscordAPIError, toError, UserError } from "../errors.js";
import { AutocompleteInteraction } from "../interactions/autocomplete.js";
import type { InteractionContext, ReplyOptions } from "../interactions/base.js";
import { CommandInteraction } from "../interactions/command.js";
import { TypedInteraction } from "../interactions/typed.js";
import { ComponentInteraction } from "../interactions/component.js";
import { FormInteraction } from "../interactions/form.js";
import { ownText } from "../languages.js";
import type { Message } from "../structures/message.js";
import type { RawInteraction } from "../types/index.js";
import { DEFAULT_SECONDS, type WaitOptions } from "../waiters.js";
import type { Emit } from "./events.js";

/** Turns an error into a message for the person who used the command, button or form. */
export type ErrorReply = (
  error: Error,
  interaction: CommandInteraction | ComponentInteraction | FormInteraction,
) => string | ReplyOptions | null | undefined | void;

/** Discord's error codes for an interaction that is unknown, answered already or too old, and for channels where the bot cannot write. */
const CANNOT_REPLY: ReadonlySet<unknown> = new Set([10015, 10062, 40060, 50027, 50001, 50013]);

const defaultErrorReply: ErrorReply = (error, interaction) =>
  error instanceof UserError ? error.message : ownText(interaction.client.texts, interaction, "aypa.failed");

/**
 * What typed commands start with, such as `"!"`, or a function that decides it for each message, for example
 * by server. Return nothing to only accept mentions of the bot.
 */
export type Prefix = string | ((message: Message) => string | null | undefined | Promise<string | null | undefined>);

/** How a command went, for statistics and logs. */
export interface CommandRun {
  /** The name of the command, such as `"tag add"`. */
  name: string;
  /** Whether it was a slash command or in a right-click menu. */
  type: "slash" | "user" | "message";
  /** Whether someone typed it as a normal message. */
  typed: boolean;
  /**
   * `"done"` if all went well, `"refused"` if the person got a `UserError`, for example because of a
   * cooldown, and `"failed"` for all other errors.
   */
  result: "done" | "refused" | "failed";
  /** What was thrown. Undefined if all went well. */
  error: Error | undefined;
  /** Milliseconds until the person got the first answer or saw "thinking…". Null if they did not. */
  answeredAfter: number | null;
  /** Milliseconds until the command was done. Includes the time it waited, for example for a click. */
  duration: number;
  /** Who used it, and where. */
  interaction: CommandInteraction;
}

/** Receives an interaction and, for IDs registered with a "*", the part the "*" stands for. */
export type InteractionHandler<T> = (interaction: T, rest: string) => unknown;

/** Runs for each thing that is collected. Call `stop` to end the collecting early. */
export type CollectHandler<T> = (item: T, stop: () => void) => unknown;

/** Runs for each click. Call `stop` to end the collecting early. */
export type ClickHandler = (click: ComponentInteraction, stop: () => void) => unknown;

/** For how long, and which ones. */
export interface CollectingOptions<T> extends WaitOptions<[item: T]> {
  /** End earlier if nothing new came for this many seconds. */
  idle?: number;
}

/** For how long, and which clicks. */
export interface CollectOptions extends WaitOptions<[click: ComponentInteraction]> {
  /** End earlier if nobody clicked for this many seconds. */
  idle?: number;
}

interface Collector {
  accepts(item: unknown): boolean;
  run(item: unknown): unknown;
}

/** The bot's commands and the code for its buttons, menus and forms. */
export class Handlers {
  readonly commands: Commands;
  readonly #components = new Map<string, InteractionHandler<ComponentInteraction>>();
  readonly #forms = new Map<string, InteractionHandler<FormInteraction>>();
  /** By what they collect: `click:` with a message ID, or `event:` with a name. */
  readonly #collectors = new Map<string, Set<Collector>>();
  #lastCollector = 0;
  readonly #client: Client;
  readonly #emit: Emit;
  readonly #report: (error: unknown) => void;
  readonly #errorReply: ErrorReply;
  readonly #prefix: Prefix | undefined;
  /** Tests have to wait for what the collectors do. */
  readonly #track: (work: () => Promise<void>) => unknown;

  constructor(client: Client, emit: Emit, report: (error: unknown) => void, track: (work: () => Promise<void>) => unknown, options: Pick<ClientOptions, "errorReply" | "prefix" | "checks">) {
    const { errorReply = defaultErrorReply, prefix, checks } = options;
    if (prefix === "") throw new AypaError('"prefix" cannot be empty, because every message would be a command');
    this.#client = client;
    this.#emit = emit;
    this.#report = report;
    this.#errorReply = errorReply;
    this.#prefix = prefix;
    this.#track = track;
    this.commands = new Commands(checks);
  }

  /** Everything by name, for reloading. */
  get registrations(): readonly Map<string, unknown>[] {
    return [this.commands.registered, this.#components, this.#forms, this.commands.groups];
  }

  component(id: string, handler: InteractionHandler<ComponentInteraction>): void {
    register(this.#components, id, handler);
  }

  form(id: string, handler: InteractionHandler<FormInteraction>): void {
    register(this.#forms, id, handler);
  }

  async collect<T>(source: string, handler: CollectHandler<T>, { seconds, idle, filter }: CollectingOptions<T>): Promise<T[]> {
    if (idle !== undefined && !(idle > 0)) throw new AypaError(`"idle" has to be above 0, got ${idle}`);
    const { waiters } = this.#client;
    const items: T[] = [];
    const key = `collect:${++this.#lastCollector}`;
    const stop = () => waiters.offer(key);
    const end = waiters.wait(key, { seconds });
    let timer: NodeJS.Timeout | undefined;
    const restart = () => {
      clearTimeout(timer);
      if (idle !== undefined && idle < (seconds ?? DEFAULT_SECONDS)) timer = setTimeout(stop, idle * 1000);
    };
    restart();
    const collector: Collector = {
      accepts: (item) => !filter || filter(item as T),
      run: (item) => {
        items.push(item as T);
        restart();
        return handler(item as T, stop);
      },
    };
    const group = this.#collectors.get(source) ?? new Set();
    this.#collectors.set(source, group.add(collector));
    try {
      await end;
      return items;
    } finally {
      clearTimeout(timer);
      group.delete(collector);
      if (!group.size) this.#collectors.delete(source);
    }
  }

  /** Hands an event to everyone who collects it. */
  collected(source: string, item: unknown): void {
    const group = this.#collectors.get(source);
    if (!group) return;
    // A copy, because one that starts to collect in here gets the next event and not this one again.
    for (const collector of [...group]) {
      const run = async () => {
        if (collector.accepts(item)) await collector.run(item);
      };
      const work = () => run().catch(this.#report);
      void this.#track(work);
    }
  }

  /** Resolves when the handler is done. `onResponse` is called when the person got the first answer. */
  async handle(raw: RawInteraction, onResponse?: () => void): Promise<void> {
    try {
      await this.#route(raw, onResponse);
    } catch (error) {
      // Nobody waits for this promise, so an error would stop the process.
      this.#report(error);
    }
  }

  /** Runs the command in a message, if there is one. */
  async handleMessage(message: Message): Promise<void> {
    try {
      await this.#type(message);
    } catch (error) {
      this.#report(error);
    }
  }

  async #type(message: Message): Promise<void> {
    const { raw, content, author } = message;
    // Bots that answer each other would never stop. The types are normal messages and replies.
    if (author.bot || raw.webhook_id || !content || (raw.type !== 0 && raw.type !== 19)) return;
    const commands = this.commands.typed();
    if (!commands.length) return;
    const start = await this.#startOf(message);
    if (!start) return;
    const match = findTyped(content.slice(start.length).trimStart(), commands);
    if (!match) return;
    const { user, texts, guilds } = this.#client;
    const locale = guilds.get(message.guildId ?? "")?.locale ?? texts?.main ?? "en-US";
    const context = this.#context();
    const interaction = new TypedInteraction(context, typedInteraction(message, match.command.name, user.id, locale), message);
    await this.#command(interaction, context, async () => {
      const channel = await checkAccess(match.command, interaction);
      await readOptions(match, interaction, start.shown, channel);
    });
  }

  /** What the message has before the command. Undefined if it is not for the bot. */
  async #startOf(message: Message): Promise<{ length: number; shown: string } | undefined> {
    const { content } = message;
    const { user } = this.#client;
    const mention = /^<@!?(\d+)>/.exec(content);
    if (mention?.[1] === user.id) return { length: mention[0].length, shown: `@${user.username} ` };
    const prefix = typeof this.#prefix === "function" ? await this.#prefix(message) : this.#prefix;
    if (!prefix || content.slice(0, prefix.length).toLowerCase() !== prefix.toLowerCase()) return undefined;
    return { length: prefix.length, shown: prefix };
  }

  #context(onResponse?: () => void): InteractionContext {
    return { client: this.#client, allowedMentions: this.#client.allowedMentions, onResponse };
  }

  /** Runs a command and tells how it went. */
  async #command(interaction: CommandInteraction, context: InteractionContext, prepare?: () => Promise<void>): Promise<void> {
    const command = this.commands.find(interaction);
    if (!command) return;
    const start = performance.now();
    let answeredAfter: number | null = null;
    const { onResponse } = context;
    context.onResponse = () => {
      answeredAfter ??= performance.now() - start;
      onResponse?.();
    };
    const run = async () => {
      await prepare?.();
      await this.commands.run(interaction);
    };
    return this.#run(run, interaction, (error) => {
      const { type = "slash", name } = command;
      const result = error === undefined ? "done" : error instanceof UserError ? "refused" : "failed";
      const typed = interaction instanceof TypedInteraction;
      this.#emit("commandRun", { name, type, typed, result, error, answeredAfter, duration: performance.now() - start, interaction });
    });
  }

  async #route(raw: RawInteraction, onResponse?: () => void): Promise<void> {
    const context = this.#context(onResponse);
    switch (raw.type) {
      case 2: {
        const interaction = new CommandInteraction(context, raw);
        this.#emit("interactionCreate", interaction);
        return this.#command(interaction, context);
      }
      case 3: {
        const interaction = new ComponentInteraction(context, raw);
        this.#emit("interactionCreate", interaction);
        // Code that is waiting for this click goes before the registered handlers.
        if (this.#client.waiters.claim(`click:${raw.message.id}`, interaction)) return;
        return this.#run(() => {
          const collector = [...(this.#collectors.get(`click:${raw.message.id}`) ?? [])].find((one) => one.accepts(interaction));
          return collector ? collector.run(interaction) : route(this.#components, interaction);
        }, interaction);
      }
      case 4: {
        const interaction = new AutocompleteInteraction(context, raw);
        this.#emit("interactionCreate", interaction);
        return this.#run(() => this.commands.autocomplete(interaction));
      }
      case 5: {
        const interaction = new FormInteraction(context, raw);
        this.#emit("interactionCreate", interaction);
        if (this.#client.waiters.claim(`form:${interaction.customId}`, interaction)) return;
        return this.#run(() => route(this.#forms, interaction), interaction);
      }
    }
  }

  /** Runs a handler. If it throws, that goes to "error", unless it is a message for the user, and the user gets a reply. */
  async #run(
    handler: () => unknown,
    interaction?: CommandInteraction | ComponentInteraction | FormInteraction,
    done?: (error?: Error) => void,
  ): Promise<void> {
    try {
      await handler();
      done?.();
    } catch (error) {
      done?.(toError(error));
      const forUser = error instanceof UserError;
      if (!forUser || !interaction) this.#report(error);
      // Someone who already got an answer does not need to know that something failed after it.
      if (!interaction || (interaction.unanswered.answered && !forUser)) return;
      try {
        const message = this.#errorReply(toError(error), interaction);
        if (message) await interaction.unanswered.notify(message);
      } catch (failure) {
        // The interaction may have run out or been answered elsewhere, which is often why the handler failed.
        const expected = failure instanceof DiscordAPIError && CANNOT_REPLY.has(failure.code);
        if (forUser || !expected) this.#report(failure);
      }
    }
  }
}

function register<T>(handlers: Map<string, InteractionHandler<T>>, id: string, handler: InteractionHandler<T>): void {
  if (handlers.has(id)) throw new AypaError(`"${id}" already has a handler`);
  handlers.set(id, handler);
}

/** Calls the handler for an exact ID, or else the one with the longest matching "*" pattern. */
function route<T extends { customId: string }>(handlers: Map<string, InteractionHandler<T>>, interaction: T): unknown {
  const id = interaction.customId;
  const exact = handlers.get(id);
  if (exact) return exact(interaction, "");
  for (let end = id.length; end >= 0; end--) {
    const handler = handlers.get(`${id.slice(0, end)}*`);
    if (handler) return handler(interaction, id.slice(end));
  }
  return undefined;
}
