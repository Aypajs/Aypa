import type { Client } from "../client.js";
import { AypaError } from "../errors.js";
import { type AllowedMentions, Message, messageBody, type MessageOptions } from "../structures/message.js";
import { User } from "../structures/user.js";
import type { RawInteraction, RawInteractionMember, RawMessage } from "../types/index.js";

const EPHEMERAL = 1 << 6;

/** What `reply()` and `followUp()` accept. */
export interface ReplyOptions extends Omit<MessageOptions, "replyTo"> {
  /** Only show the message to the user who triggered the interaction. */
  ephemeral?: boolean;
}

/** What `editReply()` and `update()` accept. */
export type EditOptions = Omit<ReplyOptions, "ephemeral">;

/** @internal */
export interface InteractionContext {
  client: Client;
  allowedMentions: AllowedMentions | undefined;
}

/** What every interaction has in common. */
export abstract class BaseInteraction<Raw extends RawInteraction = RawInteraction> {
  /** The data exactly as Discord sent it. */
  readonly raw: Raw;
  /** @internal */
  protected declare readonly context: InteractionContext;
  #user: User | undefined;
  #response: "deferred" | "sent" | undefined;

  /** @internal */
  constructor(context: InteractionContext, raw: Raw) {
    this.raw = raw;
    // Not enumerable, so logging an interaction does not print the whole client.
    Object.defineProperty(this, "context", { value: context });
  }

  get id(): string {
    return this.raw.id;
  }

  /** Null in direct messages. */
  get guildId(): string | null {
    return this.raw.guild_id ?? null;
  }

  get channelId(): string | null {
    return this.raw.channel?.id ?? null;
  }

  /** The user who triggered the interaction. */
  get user(): User {
    return (this.#user ??= new User((this.raw.member?.user ?? this.raw.user)!));
  }

  /** The user's server profile, including their roles and permissions. Null in direct messages. */
  get member(): RawInteractionMember | null {
    return this.raw.member ?? null;
  }

  /** The user's language, e.g. "en-US". */
  get locale(): string {
    return this.raw.locale;
  }

  /** Whether the interaction has been answered or deferred. Discord accepts only one first response. */
  get responded(): boolean {
    return this.#response !== undefined;
  }

  /** @internal */
  protected async respond(type: number, data?: unknown, files?: MessageOptions["files"], deferred = false): Promise<void> {
    if (this.#response === "deferred") {
      throw new AypaError("This interaction was already deferred. Use editReply() instead");
    }
    if (this.#response) {
      throw new AypaError("This interaction was already answered. Use followUp() or editReply() instead");
    }
    // Claimed before the request, so two calls at the same time cannot both be sent.
    this.#response = deferred ? "deferred" : "sent";
    try {
      await this.context.client.rest.post(`/interactions/${this.raw.id}/${this.raw.token}/callback`, {
        body: { type, data },
        files,
      });
    } catch (error) {
      this.#response = undefined;
      throw error;
    }
  }

  /** @internal */
  protected requireResponse(): void {
    if (!this.#response) throw new AypaError("This interaction has no reply yet. Use reply() or defer() first");
    this.#response = "sent";
  }
}

/** An interaction that can be answered with a message. */
export abstract class ReplyableInteraction<Raw extends RawInteraction = RawInteraction> extends BaseInteraction<Raw> {
  /** Answers with a message. Discord allows 3 seconds; call `defer()` first if you need longer. */
  async reply(message: string | ReplyOptions): Promise<void> {
    await this.respond(4, this.body(message), filesOf(message));
  }

  /** Shows "thinking…" and gives you 15 minutes to answer with `editReply()`. */
  async defer(options: { ephemeral?: boolean } = {}): Promise<void> {
    await this.respond(5, { flags: options.ephemeral ? EPHEMERAL : undefined }, undefined, true);
  }

  /** Changes the reply, or fills it in after `defer()`. */
  async editReply(message: string | EditOptions): Promise<Message> {
    this.requireResponse();
    const raw = await this.context.client.rest.patch<RawMessage>(`${this.webhook}/messages/@original`, {
      body: this.body(message),
      files: filesOf(message),
    });
    return this.wrap(raw);
  }

  /** Deletes the reply. */
  async deleteReply(): Promise<void> {
    this.requireResponse();
    await this.context.client.rest.delete(`${this.webhook}/messages/@original`);
  }

  /** Sends another message after the first reply. Works for 15 minutes. */
  async followUp(message: string | ReplyOptions): Promise<Message> {
    this.requireResponse();
    const raw = await this.context.client.rest.post<RawMessage>(this.webhook, {
      body: this.body(message),
      files: filesOf(message),
    });
    return this.wrap(raw);
  }

  /** @internal */
  protected get webhook(): string {
    return `/webhooks/${this.raw.application_id}/${this.raw.token}`;
  }

  /** @internal */
  protected body(message: string | ReplyOptions): object {
    const body = messageBody(message, this.context.allowedMentions);
    if (typeof message !== "string" && message.ephemeral) body.flags = (body.flags ?? 0) | EPHEMERAL;
    return body;
  }

  /** @internal */
  protected wrap(raw: RawMessage): Message {
    return new Message(this.context.client, { ...raw, guild_id: this.raw.guild_id });
  }
}

export function filesOf(message: string | ReplyOptions): MessageOptions["files"] {
  return typeof message === "string" ? undefined : message.files;
}
