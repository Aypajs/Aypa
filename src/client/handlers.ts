import type { Client } from "../client.js";
import { Commands } from "../commands/registry.js";
import { AypaError, DiscordAPIError, toError, UserError } from "../errors.js";
import { AutocompleteInteraction } from "../interactions/autocomplete.js";
import type { ReplyOptions } from "../interactions/base.js";
import { CommandInteraction } from "../interactions/command.js";
import { ComponentInteraction } from "../interactions/component.js";
import { FormInteraction } from "../interactions/form.js";
import { ownText } from "../languages.js";
import type { RawInteraction } from "../types/index.js";
import type { Emit } from "./events.js";

/** Turns an error into a message for the person who used the command, button or form. */
export type ErrorReply = (
  error: Error,
  interaction: CommandInteraction | ComponentInteraction | FormInteraction,
) => string | ReplyOptions | null | undefined | void;

/** Discord's error codes for an interaction that is unknown, answered already or too old. */
const CANNOT_REPLY: ReadonlySet<unknown> = new Set([10015, 10062, 40060, 50027]);

const defaultErrorReply: ErrorReply = (error, interaction) =>
  error instanceof UserError ? error.message : ownText(interaction.client.texts, interaction, "aypa.failed");

/** Receives an interaction and, for IDs registered with a "*", the part the "*" stands for. */
export type InteractionHandler<T> = (interaction: T, rest: string) => unknown;

/** The bot's commands and the code for its buttons, menus and forms. */
export class Handlers {
  readonly commands = new Commands();
  readonly #components = new Map<string, InteractionHandler<ComponentInteraction>>();
  readonly #forms = new Map<string, InteractionHandler<FormInteraction>>();
  readonly #client: Client;
  readonly #emit: Emit;
  readonly #report: (error: unknown) => void;
  readonly #errorReply: ErrorReply;

  constructor(client: Client, emit: Emit, report: (error: unknown) => void, errorReply: ErrorReply = defaultErrorReply) {
    this.#client = client;
    this.#emit = emit;
    this.#report = report;
    this.#errorReply = errorReply;
  }

  /** Everything by name, for reloading. */
  get registrations(): readonly Map<string, unknown>[] {
    return [this.commands.registered, this.#components, this.#forms];
  }

  component(id: string, handler: InteractionHandler<ComponentInteraction>): void {
    register(this.#components, id, handler);
  }

  form(id: string, handler: InteractionHandler<FormInteraction>): void {
    register(this.#forms, id, handler);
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

  async #route(raw: RawInteraction, onResponse?: () => void): Promise<void> {
    const context = { client: this.#client, allowedMentions: this.#client.allowedMentions, onResponse };
    switch (raw.type) {
      case 2: {
        const interaction = new CommandInteraction(context, raw);
        this.#emit("interactionCreate", interaction);
        return this.#run(() => this.commands.run(interaction), interaction);
      }
      case 3: {
        const interaction = new ComponentInteraction(context, raw);
        this.#emit("interactionCreate", interaction);
        // Code that is waiting for this click goes before the registered handlers.
        if (this.#client.waiters.claim(`click:${raw.message.id}`, interaction)) return;
        return this.#run(() => route(this.#components, interaction), interaction);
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
  async #run(handler: () => unknown, interaction?: CommandInteraction | ComponentInteraction | FormInteraction): Promise<void> {
    try {
      await handler();
    } catch (error) {
      const forUser = error instanceof UserError;
      if (!forUser || !interaction) this.#report(error);
      // Someone who already got an answer does not need to know that something failed after it.
      if (!interaction || (interaction.answered && !forUser)) return;
      try {
        const message = this.#errorReply(toError(error), interaction);
        if (message) await interaction.notify(message);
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
