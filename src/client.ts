import { EventEmitter } from "node:events";
import type { APIMessage, GatewayDispatchPayload } from "discord-api-types/v10";
import { AypaError } from "./errors.js";
import { Gateway, type DisconnectInfo } from "./gateway.js";
import { resolveIntents, type IntentName } from "./intents.js";
import { Message, messageBody, type AllowedMentions, type MessageOptions } from "./message.js";
import { Rest, type RestOptions } from "./rest.js";
import { User } from "./user.js";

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
  /** Every gateway event exactly as Discord sent it, including ones Aypa has no event for. */
  raw: [packet: GatewayDispatchPayload];
  /** The connection was lost. Aypa reconnects by itself when `reconnecting` is true. */
  disconnect: [info: DisconnectInfo];
  /** A fatal connection error, or anything thrown by one of your event handlers. */
  error: [error: Error];
}

/** A Discord bot. */
export class Client extends EventEmitter<ClientEvents> {
  /** Direct access to every Discord API endpoint. */
  readonly rest: Rest;
  readonly #gateway: Gateway;
  readonly #allowedMentions: AllowedMentions | undefined;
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

  async sendMessage(channelId: string, message: string | MessageOptions): Promise<Message> {
    const raw = await this.rest.post<APIMessage>(`/channels/${segment(channelId)}/messages`, {
      body: messageBody(message, this.#allowedMentions),
      files: typeof message === "string" ? undefined : message.files,
    });
    return new Message(this, raw);
  }

  /** Only works on the bot's own messages. */
  async editMessage(channelId: string, messageId: string, message: string | MessageOptions): Promise<Message> {
    const raw = await this.rest.patch<APIMessage>(`/channels/${segment(channelId)}/messages/${segment(messageId)}`, {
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

  #dispatch(packet: GatewayDispatchPayload): void {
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

/** Escapes a value for use as one URL path segment. */
function segment(value: string): string {
  if (typeof value !== "string" || !value || value === "." || value === "..") {
    throw new AypaError(`Expected a non-empty string, got ${JSON.stringify(value)}`);
  }
  return encodeURIComponent(value);
}
