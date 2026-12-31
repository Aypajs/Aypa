import type { Client } from "../client.js";
import type { ClickHandler } from "../client/handlers.js";
import { AypaError } from "../errors.js";
import { Channel } from "../structures/channel.js";
import type { Guild } from "../structures/guild.js";
import { Member } from "../structures/member.js";
import { type AllowedMentions, filesOf, Message, messageBody, type MessageOptions } from "../structures/message.js";
import { owns, Purchase } from "../structures/shop.js";
import { User } from "../structures/user.js";
import type { RawChannel, RawInteraction, RawMessage, RawMessageBody } from "../types/index.js";
import type { WaitOptions } from "../waiters.js";
import type { ComponentInteraction } from "./component.js";
import { confirm, type ConfirmOptions, type PagesOptions, showPages } from "./prompts.js";

const EPHEMERAL = 1 << 6;

/** What `reply()` and `followUp()` accept. */
export interface ReplyOptions extends Omit<MessageOptions, "replyTo" | "stickerIds"> {
  /** Only show the message to the user who triggered the interaction. */
  ephemeral?: boolean;
}

/** What `editReply()` and `update()` accept. */
export type EditOptions = Omit<ReplyOptions, "ephemeral">;

export interface ClickOptions extends WaitOptions<[click: ComponentInteraction]> {
  /** Accept clicks from everyone, not only from the user who triggered the interaction. Default: false. */
  anyone?: boolean;
}

export interface ClickCollectOptions extends ClickOptions {
  /** End earlier if nobody clicked for this many seconds. */
  idle?: number;
}

/** What Discord returns for a first response, if asked to. */
interface CallbackResult {
  interaction?: { response_message_id?: string };
}

/** @internal */
export interface InteractionContext {
  client: Client;
  allowedMentions: AllowedMentions | undefined;
  /** Called once Discord has the first response. */
  onResponse?: () => void;
}

/** What every interaction has in common. */
export abstract class BaseInteraction<Raw extends RawInteraction = RawInteraction> {
  /** The data exactly as Discord sent it. */
  readonly raw: Raw;
  /** @internal */
  protected declare readonly context: InteractionContext;
  /** The ID of the reply, once it is known. @internal */
  protected replyId: string | undefined;
  #user: User | undefined;
  #member: Member | undefined;
  #response: "deferred" | "sent" | undefined;

  /** @internal */
  constructor(context: InteractionContext, raw: Raw) {
    this.raw = raw;
    // Not enumerable, so logging an interaction does not print the whole client.
    Object.defineProperty(this, "context", { value: context });
  }

  /** The bot, for commands in their own files. */
  get client(): Client {
    return this.context.client;
  }

  /** What this person, or the server, has bought from the bot. */
  get purchases(): Purchase[] {
    return (this.raw.entitlements ?? []).map((raw) => new Purchase(this.client, raw));
  }

  /** Whether this person or the server has a product right now. */
  hasProduct(productId: string): boolean {
    return owns(this.purchases, productId);
  }

  /** The ID of the interaction. */
  get id(): string {
    return this.raw.id;
  }

  /** Null in direct messages. */
  get guildId(): string | null {
    return this.raw.guild_id ?? null;
  }

  /** The ID of the channel. */
  get channelId(): string | null {
    return this.raw.channel?.id ?? null;
  }

  /** The server, if it is cached. Null in direct messages. */
  get guild(): Guild | null {
    return this.context.client.guilds.get(this.raw.guild_id ?? "") ?? null;
  }

  /** The channel, if it is cached. */
  get channel(): Channel | null {
    const cached = this.context.client.channels.get(this.channelId ?? "");
    // The cache has no details of channels the bot cannot see, but interactions do.
    if (cached?.hidden) return new Channel(this.context.client, { ...this.raw.channel, guild_id: this.raw.guild_id } as RawChannel);
    return cached ?? null;
  }

  /** The user who triggered the interaction. */
  get user(): User {
    return (this.#user ??= new User((this.raw.member?.user ?? this.raw.user)!));
  }

  /** The user's server profile, including their roles and permissions. Null in direct messages. */
  get member(): Member | null {
    const { member, guild_id } = this.raw;
    if (!member || !guild_id) return null;
    return (this.#member ??= new Member(this.context.client, guild_id, member));
  }

  /** The user's language, e.g. "en-US". */
  get locale(): string {
    return this.raw.locale;
  }

  /** How large a file can be here, in bytes. Depends on the server's boosts. Null for typed commands, because Discord does not say it. */
  get uploadLimit(): number | null {
    return this.raw.attachment_size_limit ?? null;
  }

  /** Whether the interaction has been answered or deferred. Discord accepts only one first response. */
  get responded(): boolean {
    return this.#response !== undefined;
  }

  /** @internal */
  protected async respond(type: number, data?: object, files?: MessageOptions["files"], deferred = false): Promise<void> {
    if (this.#response === "deferred") {
      throw new AypaError("This interaction was already deferred. Use editReply() instead");
    }
    if (this.#response) {
      throw new AypaError("This interaction was already answered. Use followUp() or editReply() instead");
    }
    // Claimed before the request, so two calls at the same time cannot both be sent.
    this.#response = deferred ? "deferred" : "sent";
    try {
      this.replyId = await this.deliver(type, data, files);
      this.context.onResponse?.();
    } catch (error) {
      this.#response = undefined;
      throw error;
    }
  }

  /** Sends the first response. Resolves with the ID of the reply, if it is needed. @internal */
  protected async deliver(type: number, data?: object, files?: MessageOptions["files"]): Promise<string | undefined> {
    const path = `/interactions/${this.raw.id}/${this.raw.token}/callback`;
    const result = await this.context.client.rest.post<CallbackResult | undefined>(path, {
      body: { type, data },
      files,
      // The ID is only needed to wait for clicks.
      query: type === 4 && data && "components" in data && data.components ? { with_response: true } : undefined,
    });
    return result?.interaction?.response_message_id;
  }

  /** Whether the user got an answer, and not only a `defer()`. @internal */
  get answered(): boolean {
    return this.#response === "sent";
  }

  /** @internal */
  protected requireReply(): void {
    if (!this.#response) throw new AypaError("This interaction has no reply yet. Use reply() or defer() first");
  }

  /** @internal */
  protected requireResponse(): void {
    this.requireReply();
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
      body: this.body(message, true),
      files: filesOf(message),
      answer: true,
    });
    this.replyId = raw.id;
    return this.wrap(raw);
  }

  /**
   * Waits for the user to use a button or menu on the reply. Resolves with undefined if they do not
   * within `seconds`, 60 by default. The click does not reach handlers from `client.component()`.
   */
  async waitForClick({ seconds, anyone = false, filter }: ClickOptions = {}): Promise<ComponentInteraction | undefined> {
    const id = await this.replyToClick();
    return this.context.client.waiters.wait<[ComponentInteraction]>(`click:${id}`, {
      seconds,
      filter: (click) => (anyone || click.user.id === this.user.id) && (!filter || filter(click)),
    });
  }

  /**
   * Runs a function for every click on a button or menu of the reply, for 60 seconds unless you set `seconds`.
   * Resolves with all clicks once that is over, or once the function calls `stop()`. The clicks do not reach
   * handlers from `client.component()`.
   */
  async collectClicks(handler: ClickHandler, { seconds, idle, anyone = false, filter }: ClickCollectOptions = {}): Promise<ComponentInteraction[]> {
    return this.context.client.collectClicks(await this.replyToClick(), handler, {
      seconds,
      idle,
      filter: (click) => (anyone || click.user.id === this.user.id) && (!filter || filter(click)),
    });
  }

  /** The ID of the message with the buttons. @internal */
  protected async replyToClick(): Promise<string> {
    this.requireReply();
    return (this.replyId ??= (await this.context.client.rest.get<RawMessage>(`${this.webhook}/messages/@original`, { answer: true })).id);
  }

  /**
   * Answers with several pages, and buttons to go back and forth. Resolves when nobody has used the
   * buttons for a while and they are gone. Also works after `defer()`.
   */
  pages(pages: readonly (string | EditOptions)[], options: PagesOptions = {}): Promise<void> {
    return showPages(this, pages, options);
  }

  /**
   * Answers with a question and two buttons. Resolves with true for "Yes", and with false for "No" or
   * no answer. The buttons are gone after that. Use `editReply()` or `followUp()` to go on.
   */
  confirm(message: string | ReplyOptions, options: ConfirmOptions = {}): Promise<boolean> {
    return confirm(this, message, options);
  }

  /** Deletes the reply. */
  async deleteReply(): Promise<void> {
    this.requireResponse();
    await this.context.client.rest.delete(`${this.webhook}/messages/@original`, { answer: true });
  }

  /** Sends another message after the first reply. Works for 15 minutes. Right after `defer()`, Discord makes it the first reply. */
  async followUp(message: string | ReplyOptions): Promise<Message> {
    this.requireResponse();
    const raw = await this.context.client.rest.post<RawMessage>(this.webhook, {
      body: this.body(message),
      files: filesOf(message),
      answer: true,
    });
    return this.wrap(raw);
  }

  /** What the person waits for if the handler fails now. @internal */
  get unanswered(): ReplyableInteraction {
    return this;
  }

  /** Shows a message in whichever way is still possible, and privately unless `defer()` was public. @internal */
  async notify(message: string | ReplyOptions): Promise<void> {
    const { ephemeral = true, ...options }: ReplyOptions = typeof message === "string" ? { content: message } : message;
    if (!this.responded) await this.reply({ ...options, ephemeral });
    else if (this.isWaiting) await this.editReply(options);
    else await this.followUp({ ...options, ephemeral });
  }

  /** Whether the user sees "thinking…" now. @internal */
  get isWaiting(): boolean {
    return this.responded && !this.answered;
  }

  /** @internal */
  protected get webhook(): string {
    return `/webhooks/${this.raw.application_id}/${this.raw.token}`;
  }

  /** @internal */
  protected body(message: string | ReplyOptions, editing = false): RawMessageBody {
    const body = messageBody(message, this.context.allowedMentions, editing);
    if (typeof message !== "string" && message.ephemeral) body.flags = (body.flags ?? 0) | EPHEMERAL;
    return body;
  }

  /** @internal */
  protected wrap(raw: RawMessage): Message {
    return new Message(this.context.client, { ...raw, guild_id: this.raw.guild_id });
  }
}
