import type { Client } from "../client.js";
import { AypaError } from "../errors.js";
import { Rest, type RestOptions } from "../rest/rest.js";
import { segment } from "../rest/route.js";
import type { RawMessage, RawWebhook } from "../types/index.js";
import { imageData } from "./image.js";
import { type AllowedMentions, filesOf, messageBody, type MessageOptions } from "./message.js";

export interface WebhookOptions {
  /** Default mention rules for every message. `@everyone` is off unless allowed here or per message. */
  allowedMentions?: AllowedMentions;
  /** How requests to Discord are made. */
  rest?: RestOptions;
}

export interface CreateWebhookOptions {
  /** The name of the webhook. */
  name: string;
  /** A PNG, JPEG, GIF or WebP image. */
  avatar?: Uint8Array;
  /** Shown in the server's audit log. */
  reason?: string;
}

export interface EditWebhookOptions {
  /** The name of the webhook. */
  name?: string;
  /** A PNG, JPEG, GIF or WebP image, or null to remove it. */
  avatar?: Uint8Array | null;
  /** Moves the webhook. Only for webhooks from a channel or server. */
  channelId?: string;
  /** Shown in the server's audit log. */
  reason?: string;
}

export interface WebhookMessageOptions extends Omit<MessageOptions, "replyTo" | "stickerIds"> {
  /** Replaces the webhook's name for this message. */
  username?: string;
  /** Replaces the webhook's avatar for this message. */
  avatarURL?: string;
  /** Posts in a thread of the webhook's channel. */
  threadId?: string;
  /** Forum channels: starts a post with this title. */
  threadName?: string;
  /** Forum channels: tag IDs for the new post. */
  tagIds?: readonly string[];
}

/** Posts messages in one channel, under any name. Needs no bot. */
export class Webhook {
  /** The ID of the webhook. */
  readonly id: string;
  /** The data as Discord sent it, but without the secret token. Undefined for webhooks made from a URL. */
  readonly raw: Omit<RawWebhook, "token" | "url"> | undefined;
  readonly #token: string | undefined;
  readonly #rest: Rest;
  readonly #client: Client | undefined;
  readonly #allowedMentions: AllowedMentions | undefined;

  /** Takes the URL from Discord's channel settings. Keep it secret: everyone who has it can post. */
  constructor(url: string | undefined, options?: WebhookOptions);
  /** @internal */
  constructor(raw: RawWebhook, client: Client);
  constructor(source: string | undefined | RawWebhook, options: WebhookOptions | Client = {}) {
    if (typeof source === "object") {
      const { token, url: _, ...raw } = source;
      this.id = raw.id;
      this.raw = raw;
      this.#token = token;
      this.#client = options as Client;
      this.#rest = this.#client.rest;
    } else {
      const [, id, token] = /\/webhooks\/(\d+)\/([\w-]+)/.exec(source ?? "") ?? [];
      // The value is not shown, because it may contain the token.
      if (!id || !token) throw new AypaError("A webhook URL is required. Is your environment variable set?");
      this.id = id;
      this.#token = token;
      this.#rest = new Rest(undefined, (options as WebhookOptions).rest);
    }
    this.#allowedMentions = options.allowedMentions;
  }

  /** Null for webhooks made from a URL. */
  get name(): string | null {
    return this.raw?.name ?? null;
  }

  /** Null for webhooks made from a URL. */
  get channelId(): string | null {
    return this.raw?.channel_id ?? null;
  }

  /** The address to post to, which is secret. Null if Discord does not let the bot use this webhook. */
  get url(): string | null {
    return this.#token ? `https://discord.com/api/webhooks/${this.id}/${this.#token}` : null;
  }

  /** Sends a message. */
  async send(message: string | WebhookMessageOptions): Promise<WebhookMessage> {
    const options = typeof message === "string" ? { content: message } : message;
    if (options.voice) throw new AypaError("Webhooks cannot send voice messages. Send it with the bot: channel.send()");
    const raw = await this.#rest.post<RawMessage>(this.#path, {
      body: {
        ...messageBody(options, this.#allowedMentions),
        username: options.username,
        avatar_url: options.avatarURL,
        thread_name: options.threadName,
        applied_tags: options.tagIds,
      },
      files: filesOf(options),
      // Without this, Discord drops components from webhooks that do not belong to the bot.
      query: { wait: true, thread_id: options.threadId, with_components: withComponents(options) },
    });
    // A new forum post is a thread too, and its messages can only be found through it.
    return new WebhookMessage(this, raw, options.threadId ?? (options.threadName ? raw.channel_id : undefined));
  }

  /** `threadId` is needed for messages in threads. */
  async fetchMessage(messageId: string, threadId?: string): Promise<WebhookMessage> {
    const path = `${this.#path}/messages/${segment(messageId)}`;
    const raw = await this.#rest.get<RawMessage>(path, { query: { thread_id: threadId } });
    return new WebhookMessage(this, raw, threadId);
  }

  /** Changes a message this webhook has sent. `threadId` is needed for messages in threads. */
  async editMessage(messageId: string, message: string | MessageOptions, threadId?: string): Promise<WebhookMessage> {
    const raw = await this.#rest.patch<RawMessage>(`${this.#path}/messages/${segment(messageId)}`, {
      body: messageBody(message, this.#allowedMentions, true),
      files: filesOf(message),
      query: { thread_id: threadId, with_components: withComponents(message) },
    });
    return new WebhookMessage(this, raw, threadId);
  }

  /** Deletes a message this webhook has sent. `threadId` is needed for messages in threads. */
  async deleteMessage(messageId: string, threadId?: string): Promise<void> {
    await this.#rest.delete(`${this.#path}/messages/${segment(messageId)}`, { query: { thread_id: threadId } });
  }

  /** Changes the webhook. Only what you name changes. */
  async edit({ name, avatar, channelId, reason }: EditWebhookOptions): Promise<Webhook> {
    if (channelId !== undefined && !this.#client) {
      throw new AypaError("A webhook made from a URL cannot be moved to another channel");
    }
    const raw = await this.#rest.patch<RawWebhook>(this.#ownPath, {
      body: { name, avatar: avatar && imageData(avatar), channel_id: channelId },
      reason,
    });
    return this.#client ? new Webhook({ ...raw, token: raw.token ?? this.#token }, this.#client) : this;
  }

  /** Deletes the webhook. */
  async delete(reason?: string): Promise<void> {
    await this.#rest.delete(this.#ownPath, { reason });
  }

  /** For messages, which need the token. */
  get #path(): string {
    if (!this.#token) throw new AypaError("The bot cannot post with this webhook, because it belongs to another app");
    return `/webhooks/${this.id}/${this.#token}`;
  }

  /** For the webhook itself. Bots use their permissions, so that it works without a token too. */
  get #ownPath(): string {
    return this.#client ? `/webhooks/${this.id}` : this.#path;
  }
}

/** A message sent by a webhook. */
export class WebhookMessage {
  readonly #webhook: Webhook;
  readonly #threadId: string | undefined;

  /** @internal */
  constructor(
    webhook: Webhook,
    /** The data exactly as Discord sent it. */
    readonly raw: RawMessage,
    threadId: string | undefined,
  ) {
    this.#webhook = webhook;
    this.#threadId = threadId;
  }

  /** The ID of the message. */
  get id(): string {
    return this.raw.id;
  }

  /** The thread's ID for messages in threads. */
  get channelId(): string {
    return this.raw.channel_id;
  }

  /** The text. */
  get content(): string {
    return this.raw.content;
  }

  /** Changes the message. Only what you name changes. */
  edit(message: string | MessageOptions): Promise<WebhookMessage> {
    return this.#webhook.editMessage(this.id, message, this.#threadId);
  }

  /** Deletes the message. */
  delete(): Promise<void> {
    return this.#webhook.deleteMessage(this.id, this.#threadId);
  }
}

export function webhookBody({ name, avatar }: CreateWebhookOptions): object {
  return { name, avatar: avatar && imageData(avatar) };
}

function withComponents(message: string | MessageOptions): true | undefined {
  return typeof message === "object" && (message.components || message.layout) ? true : undefined;
}
