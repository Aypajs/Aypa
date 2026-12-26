import { EventEmitter } from "node:events";
import type { CommandOption } from "./commands/options.js";
import { Commands, type MessageCommand, type SlashCommand, type UserCommand } from "./commands/registry.js";
import { AypaError } from "./errors.js";
import { type DisconnectInfo, Gateway } from "./gateway/gateway.js";
import { type IntentName, resolveIntents } from "./gateway/intents.js";
import { AutocompleteInteraction } from "./interactions/autocomplete.js";
import { CommandInteraction } from "./interactions/command.js";
import { ComponentInteraction } from "./interactions/component.js";
import type { Interaction } from "./interactions/index.js";
import { ModalInteraction } from "./interactions/modal.js";
import { Rest, type RestOptions } from "./rest/rest.js";
import { type AllowedMentions, Message, messageBody, type MessageOptions } from "./structures/message.js";
import { User } from "./structures/user.js";
import type { GatewayPacket, RawInteraction, RawMessage } from "./types/index.js";

export interface ClientOptions {
  /** Which events to receive: intent names, or a raw bitfield. */
  intents: readonly IntentName[] | number;
  /** Default mention rules for every message. `@everyone` is off unless allowed here or per message. */
  allowedMentions?: AllowedMentions;
  rest?: RestOptions;
}

export interface DeletedMessage {
  id: string;
  channelId: string;
  /** Null in direct messages. */
  guildId: string | null;
}

export interface ClientEvents {
  /** The bot is online. Emitted again if Discord starts a new session after a disconnect. */
  ready: [];
  messageCreate: [message: Message];
  messageUpdate: [message: Message];
  /** Emitted once per message, also for bulk deletes. */
  messageDelete: [message: DeletedMessage];
  /** Any interaction, before its registered handler runs. Useful for logging or handling everything yourself. */
  interactionCreate: [interaction: Interaction];
  /** Every gateway event exactly as Discord sent it, including ones Aypa has no event for. */
  raw: [packet: GatewayPacket];
  /** The connection was lost. Aypa reconnects by itself when `reconnecting` is true. */
  disconnect: [info: DisconnectInfo];
  /** A fatal connection error, or anything thrown by one of your event handlers. */
  error: [error: Error];
}

/** Receives an interaction and, for IDs registered with a "*", the part the "*" stands for. */
export type InteractionHandler<T> = (interaction: T, rest: string) => unknown;

/** A Discord bot. */
export class Client extends EventEmitter<ClientEvents> {
  /** Direct access to every Discord API endpoint. */
  readonly rest: Rest;
  readonly #gateway: Gateway;
  readonly #allowedMentions: AllowedMentions | undefined;
  readonly #commands = new Commands();
  readonly #components = new Map<string, InteractionHandler<ComponentInteraction>>();
  readonly #modals = new Map<string, InteractionHandler<ModalInteraction>>();
  #user: User | undefined;

  constructor(token: string | undefined, options: ClientOptions) {
    // Sends rejections from async event handlers to the "error" event.
    super({ captureRejections: true });
    const clean = typeof token === "string" ? token.trim().replace(/^Bot\s+/i, "") : "";
    if (!clean) throw new AypaError("A bot token is required. Is your environment variable set?");
    const intents = resolveIntents(options?.intents);
    this.#allowedMentions = options.allowedMentions;
    this.rest = new Rest(clean, options.rest);
    this.#gateway = new Gateway(clean, intents, this.rest, {
      dispatch: (packet) => this.#dispatch(packet),
      disconnect: (info) => this.#emit("disconnect", info),
      error: (error) => this.emit("error", error),
    });
  }

  /** The bot's own user. Available once `connect()` has finished. */
  get user(): User {
    if (!this.#user) throw new AypaError("client.user is not available until the client is ready");
    return this.#user;
  }

  /** Connects to Discord. Resolves when the bot is ready, rejects if it cannot log in. */
  connect(): Promise<void> {
    return this.#gateway.connect();
  }

  /** Disconnects and stops reconnecting. */
  close(): void {
    this.#gateway.close();
  }

  /** Registers a command. Discord only shows it to users after `syncCommands()`. */
  command<const O extends Record<string, CommandOption> = {}>(command: SlashCommand<O>): this;
  command(command: UserCommand | MessageCommand): this;
  command(command: SlashCommand<{}> | UserCommand | MessageCommand): this {
    this.#commands.add(command);
    return this;
  }

  /**
   * Handles buttons and select menus with this ID. End the ID with "*" to match everything that
   * starts with it: `"vote:*"` handles `"vote:yes"` and passes `"yes"` as the second argument.
   */
  component(id: string, handler: InteractionHandler<ComponentInteraction>): this {
    register(this.#components, id, handler);
    return this;
  }

  /** Handles submitted forms with this ID. Supports "*" like `component()`. */
  modal(id: string, handler: InteractionHandler<ModalInteraction>): this {
    register(this.#modals, id, handler);
    return this;
  }

  /**
   * Replaces the bot's command list on Discord with the registered commands. Commands that are not
   * registered are removed. Works without connecting.
   */
  async syncCommands(options: { guildId?: string } = {}): Promise<void> {
    const body = this.#commands.body();
    if (!body.length) throw new AypaError("There are no commands to sync. Register them with client.command() first");
    const scope = options.guildId === undefined ? "" : `/guilds/${segment(options.guildId)}`;
    const { id } = await this.rest.get<{ id: string }>("/applications/@me");
    await this.rest.put(`/applications/${id}${scope}/commands`, { body });
  }

  async sendMessage(channelId: string, message: string | MessageOptions): Promise<Message> {
    const raw = await this.rest.post<RawMessage>(`/channels/${segment(channelId)}/messages`, {
      body: messageBody(message, this.#allowedMentions),
      files: typeof message === "string" ? undefined : message.files,
    });
    return new Message(this, raw);
  }

  /** Only works on the bot's own messages. */
  async editMessage(channelId: string, messageId: string, message: string | MessageOptions): Promise<Message> {
    const raw = await this.rest.patch<RawMessage>(`/channels/${segment(channelId)}/messages/${segment(messageId)}`, {
      body: messageBody(message, this.#allowedMentions),
      files: typeof message === "string" ? undefined : message.files,
    });
    return new Message(this, raw);
  }

  async deleteMessage(channelId: string, messageId: string, reason?: string): Promise<void> {
    await this.rest.delete(`/channels/${segment(channelId)}/messages/${segment(messageId)}`, { reason });
  }

  /** Reacts with a unicode emoji ("👍") or a custom one ("name:id"). */
  async addReaction(channelId: string, messageId: string, emoji: string): Promise<void> {
    await this.rest.put(
      `/channels/${segment(channelId)}/messages/${segment(messageId)}/reactions/${segment(emoji)}/@me`,
    );
  }

  /** Emits an event, sending anything a handler throws to "error" so it cannot break the connection. */
  #emit<K extends Exclude<keyof ClientEvents, "error">>(event: K, ...args: ClientEvents[K]): void {
    try {
      (this.emit as (event: K, ...args: ClientEvents[K]) => boolean).call(this, event, ...args);
    } catch (error) {
      this.emit("error", error instanceof Error ? error : new AypaError(String(error), { cause: error }));
    }
  }

  #interaction(raw: RawInteraction): void {
    const context = { client: this, allowedMentions: this.#allowedMentions };
    switch (raw.type) {
      case 2: {
        const interaction = new CommandInteraction(context, raw);
        this.#emit("interactionCreate", interaction);
        this.#run(() => this.#commands.run(interaction));
        break;
      }
      case 3: {
        const interaction = new ComponentInteraction(context, raw);
        this.#emit("interactionCreate", interaction);
        this.#run(() => route(this.#components, interaction));
        break;
      }
      case 4: {
        const interaction = new AutocompleteInteraction(context, raw);
        this.#emit("interactionCreate", interaction);
        this.#run(() => this.#commands.autocomplete(interaction));
        break;
      }
      case 5: {
        const interaction = new ModalInteraction(context, raw);
        this.#emit("interactionCreate", interaction);
        this.#run(() => route(this.#modals, interaction));
        break;
      }
    }
  }

  /** Runs a handler, sending anything it throws to "error". */
  async #run(handler: () => unknown): Promise<void> {
    try {
      await handler();
    } catch (error) {
      this.emit("error", error instanceof Error ? error : new AypaError(String(error), { cause: error }));
    }
  }

  #dispatch(packet: GatewayPacket): void {
    if (packet.t === "READY") this.#user = new User(packet.d.user);
    this.#emit("raw", packet);
    switch (packet.t) {
      case "READY":
        this.#emit("ready");
        break;
      case "MESSAGE_CREATE":
        this.#emit("messageCreate", new Message(this, packet.d));
        break;
      case "MESSAGE_UPDATE":
        this.#emit("messageUpdate", new Message(this, packet.d));
        break;
      case "INTERACTION_CREATE":
        this.#interaction(packet.d);
        break;
      case "MESSAGE_DELETE":
      case "MESSAGE_DELETE_BULK": {
        const ids = "ids" in packet.d ? packet.d.ids : [packet.d.id];
        for (const id of ids) {
          this.#emit("messageDelete", { id, channelId: packet.d.channel_id, guildId: packet.d.guild_id ?? null });
        }
        break;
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

/** Escapes a value for use as one URL path segment. */
function segment(value: string): string {
  if (typeof value !== "string" || !value || value === "." || value === "..") {
    throw new AypaError(`Expected a non-empty string, got ${JSON.stringify(value)}`);
  }
  return encodeURIComponent(value);
}
