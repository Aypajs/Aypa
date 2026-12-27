import type { Client } from "../client.js";
import type { RawChannel, RawInvite, RawMessage, RawWebhook } from "../types/index.js";
import type { WaitOptions } from "../waiters.js";
import type { Guild } from "./guild.js";
import { Invite, inviteBody, type InviteOptions } from "./invite.js";
import { type FetchMessagesOptions, filesOf, Message, messageBody, type MessageOptions } from "./message.js";
import { type PermissionInput, resolvePermissions } from "./permissions.js";
import type { VoiceState } from "./voice.js";
import { type CreateWebhookOptions, Webhook, webhookBody } from "./webhook.js";

/** Allows or denies permissions in one channel, for one role or member. */
export interface PermissionOverwrite {
  /** Role or user ID. The server's own ID stands for @everyone. */
  id: string;
  type: "role" | "member";
  allow?: PermissionInput;
  deny?: PermissionInput;
}

export interface EditChannelOptions {
  name?: string;
  topic?: string | null;
  /** The category to put the channel in, or null for none. */
  parentId?: string | null;
  position?: number;
  nsfw?: boolean;
  /** Seconds members have to wait between messages. 0 turns it off. */
  slowmode?: number;
  /** Voice channels: how many people can join. 0 means no limit. */
  userLimit?: number;
  /** Replaces all existing overwrites. */
  permissionOverwrites?: readonly PermissionOverwrite[];
  /** Threads only. */
  archived?: boolean;
  /** Threads only. */
  locked?: boolean;
  /** Shown in the server's audit log. */
  reason?: string;
}

export interface CreateChannelOptions extends Omit<EditChannelOptions, "archived" | "locked"> {
  name: string;
  /** Discord's channel type number: 0 text, 2 voice, 4 category, 5 announcement, 13 stage, 15 forum. Default: 0. */
  type?: number;
}

export interface ThreadOptions {
  name: string;
  /** Minutes without activity before the thread is hidden from the channel list. */
  autoArchive?: 60 | 1440 | 4320 | 10080;
  /** Seconds members have to wait between messages. */
  slowmode?: number;
  /** Shown in the server's audit log. */
  reason?: string;
}

export interface CreateThreadOptions extends ThreadOptions {
  /** Only people who are added can see the thread. Default: false. */
  private?: boolean;
  /** The first message. Required in forum channels, and only used there. */
  message?: string | MessageOptions;
  /** Tag IDs, for forum channels. */
  tags?: readonly string[];
}

export interface MessageWaitOptions extends WaitOptions<[message: Message]> {
  /** Only accept messages from this user. */
  userId?: string;
}

/** Marks a channel whose details Discord leaves out, because the bot cannot see it. */
const HIDDEN_FLAG = 1 << 17;

/** A channel, category or thread. */
export class Channel {
  readonly #client: Client;

  constructor(
    client: Client,
    /** The data exactly as Discord sent it. */
    readonly raw: RawChannel,
  ) {
    this.#client = client;
  }

  get id(): string {
    return this.raw.id;
  }

  /** Discord's number: 0 text, 1 DM, 2 voice, 4 category, 5 announcement, 10-12 threads, 13 stage, 15 forum. */
  get type(): number {
    return this.raw.type;
  }

  /** Empty in direct messages. */
  get name(): string {
    return this.raw.name ?? "";
  }

  /** Null in direct messages. */
  get guildId(): string | null {
    return this.raw.guild_id ?? null;
  }

  /** The server, if it is cached. */
  get guild(): Guild | null {
    return this.#client.guilds.get(this.raw.guild_id ?? "") ?? null;
  }

  get topic(): string | null {
    return this.raw.topic ?? null;
  }

  /** The category, or for threads the channel they are in. */
  get parentId(): string | null {
    return this.raw.parent_id ?? null;
  }

  get position(): number {
    return this.raw.position ?? 0;
  }

  get nsfw(): boolean {
    return this.raw.nsfw ?? false;
  }

  /**
   * Whether the bot cannot see this channel. Discord then only tells its `id`, `type`, `position` and
   * `parentId`. The other details, including the name, are placeholders.
   */
  get hidden(): boolean {
    return ((this.raw.flags ?? 0) & HIDDEN_FLAG) !== 0;
  }

  get isThread(): boolean {
    return this.type >= 10 && this.type <= 12;
  }

  /** Who is in this voice channel. Needs the `guildVoiceStates` intent and the server to be cached. */
  get voiceStates(): VoiceState[] {
    return [...(this.guild?.voiceStates.values() ?? [])].filter(({ channelId }) => channelId === this.id);
  }

  send(message: string | MessageOptions): Promise<Message> {
    return this.#client.sendMessage(this.id, message);
  }

  fetchMessage(messageId: string): Promise<Message> {
    return this.#client.fetchMessage(this.id, messageId);
  }

  /** Newest first. */
  fetchMessages(options?: FetchMessagesOptions): Promise<Message[]> {
    return this.#client.fetchMessages(this.id, options);
  }

  /** Discord refuses this for messages older than two weeks. */
  deleteMessages(messageIds: readonly string[], reason?: string): Promise<void> {
    return this.#client.deleteMessages(this.id, messageIds, reason);
  }

  /** Pinned messages, the last pinned first, up to 50 at a time. For more, pass the last `pinnedAt` as `before`. */
  async fetchPins({ limit, before }: { limit?: number; before?: Date } = {}): Promise<{ message: Message; pinnedAt: Date }[]> {
    const { items } = await this.#client.rest.get<{ items: { pinned_at: string; message: RawMessage }[] }>(
      `/channels/${this.id}/messages/pins`,
      { query: { limit, before: before?.toISOString() } },
    );
    return items.map((pin) => ({ message: new Message(this.#client, pin.message), pinnedAt: new Date(pin.pinned_at) }));
  }

  /**
   * Waits for someone to write in this channel. Messages from bots are ignored. Resolves with
   * undefined if nobody does within `seconds`, 60 by default.
   */
  waitForMessage({ seconds, userId, filter }: MessageWaitOptions = {}): Promise<Message | undefined> {
    return this.#client.waitFor("messageCreate", {
      seconds,
      filter: (message) =>
        message.channelId === this.id &&
        !message.author.bot &&
        (userId === undefined || message.author.id === userId) &&
        (!filter || filter(message)),
    });
  }

  /** Starts a thread without a message, or a post in a forum channel. */
  async createThread(options: CreateThreadOptions): Promise<Channel> {
    const { message } = options;
    const raw = await this.#client.rest.post<RawChannel & { message?: RawMessage }>(`/channels/${this.id}/threads`, {
      body: {
        ...threadBody(options),
        ...(message === undefined
          ? { type: options.private ? 12 : this.type === 5 ? 10 : 11 }
          : { message: messageBody(message, this.#client.allowedMentions), applied_tags: options.tags }),
      },
      files: message === undefined ? undefined : filesOf(message),
      reason: options.reason,
    });
    return new Channel(this.#client, raw);
  }

  /** Needs the `CreateInstantInvite` permission. */
  async createInvite(options: InviteOptions = {}): Promise<Invite> {
    const raw = await this.#client.rest.post<RawInvite>(`/channels/${this.id}/invites`, {
      body: inviteBody(options),
      reason: options.reason,
    });
    return new Invite(this.#client, raw);
  }

  /** Needs the `ManageChannels` permission. */
  async fetchInvites(): Promise<Invite[]> {
    const invites = await this.#client.rest.get<RawInvite[]>(`/channels/${this.id}/invites`);
    return invites.map((raw) => new Invite(this.#client, raw));
  }

  /** Needs the `ManageWebhooks` permission. */
  async createWebhook(options: CreateWebhookOptions): Promise<Webhook> {
    const raw = await this.#client.rest.post<RawWebhook>(`/channels/${this.id}/webhooks`, {
      body: webhookBody(options),
      reason: options.reason,
    });
    return new Webhook(raw, this.#client);
  }

  /** Needs the `ManageWebhooks` permission. */
  async fetchWebhooks(): Promise<Webhook[]> {
    const webhooks = await this.#client.rest.get<RawWebhook[]>(`/channels/${this.id}/webhooks`);
    return webhooks.map((raw) => new Webhook(raw, this.#client));
  }

  async edit(options: EditChannelOptions): Promise<Channel> {
    const raw = await this.#client.rest.patch<RawChannel>(`/channels/${this.id}`, {
      body: channelBody(options),
      reason: options.reason,
    });
    return new Channel(this.#client, raw);
  }

  async delete(reason?: string): Promise<void> {
    await this.#client.rest.delete(`/channels/${this.id}`, { reason });
  }

  /** Links to the channel when put in a message. */
  toString(): string {
    return `<#${this.id}>`;
  }
}

export function threadBody({ name, autoArchive, slowmode }: ThreadOptions): object {
  return { name, auto_archive_duration: autoArchive, rate_limit_per_user: slowmode };
}

export function channelBody(options: EditChannelOptions & { type?: number }): object {
  return {
    name: options.name,
    type: options.type,
    topic: options.topic,
    parent_id: options.parentId,
    position: options.position,
    nsfw: options.nsfw,
    rate_limit_per_user: options.slowmode,
    user_limit: options.userLimit,
    archived: options.archived,
    locked: options.locked,
    permission_overwrites: options.permissionOverwrites?.map(({ id, type, allow = 0n, deny = 0n }) => ({
      id,
      type: type === "role" ? 0 : 1,
      allow: String(resolvePermissions(allow)),
      deny: String(resolvePermissions(deny)),
    })),
  };
}
