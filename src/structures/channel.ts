import type { Client } from "../client.js";
import { emojiBody, emojiName } from "../components/emoji.js";
import { AypaError } from "../errors.js";
import { segment } from "../rest/route.js";
import type { RawChannel, RawInvite, RawMember, RawMessage, RawStageInstance, RawThreadMember, RawWebhook } from "../types/index.js";
import type { WaitOptions } from "../waiters.js";
import { type ChannelType, channelTypeName, channelTypeNumber } from "./channel-type.js";
import type { Guild } from "./guild.js";
import { Invite, inviteBody, type InviteOptions } from "./invite.js";
import { Member } from "./member.js";
import { type ChannelMessageOptions, type FetchMessagesOptions, filesOf, Message, messageBody, type MessageOptions } from "./message.js";
import { positionsBody } from "./order.js";
import { type PermissionInput, resolvePermissions } from "./permissions.js";
import { search, type SearchThreadsOptions, searchThreadsQuery } from "./search.js";
import { Stage, stageBody, type StageOptions } from "./stage.js";
import type { VoiceState } from "./voice.js";
import { type CreateWebhookOptions, Webhook, webhookBody } from "./webhook.js";

/** Allows or denies permissions in one channel, for one role or member. */
export interface PermissionOverwrite {
  /** Role or user ID. The server's own ID stands for @everyone. */
  id: string;
  /** Whether this is about a role or a member. */
  type: "role" | "member";
  /** What they may do here, whatever their roles say. */
  allow?: PermissionInput;
  /** What they may not do here, whatever their roles say. */
  deny?: PermissionInput;
}

export interface SetPermissionsOptions {
  /** What they may do here from now on, whatever their roles say. */
  allow?: PermissionInput;
  /** What they may not do here from now on, whatever their roles say. */
  deny?: PermissionInput;
  /** What their roles decide again. */
  reset?: PermissionInput;
  /** Shown in the server's audit log. */
  reason?: string;
}

export interface ForumTagOptions {
  /** Set for tags that already exist. */
  id?: string;
  /** Up to 20 characters. */
  name: string;
  /** A unicode emoji ("👍") or a custom one ("name:id"). */
  emoji?: string | null;
  /** Only members with the `ManageThreads` permission can use it. Default: false. */
  moderated?: boolean;
}

/** A tag that people can put on posts in a forum channel. */
export interface ForumTag extends Required<ForumTagOptions> {}

export interface FetchArchivedThreadsOptions {
  /** Fetch private threads instead of public ones. Needs the `ManageThreads` permission. */
  private?: boolean;
  /** Up to 100. */
  limit?: number;
  /** Only threads that were archived before this. */
  before?: Date;
}

/** A thread that was deleted. */
export interface DeletedThread {
  /** The ID of the thread. */
  id: string;
  /** The ID of the server. */
  guildId: string;
  /** The channel it was in. */
  parentId: string;
  /** Undefined if it was not cached, for example because it was archived. */
  thread: Channel | undefined;
}

export interface EditChannelOptions {
  /** The name of the channel. */
  name?: string;
  /** The topic of the channel. */
  topic?: string | null;
  /** The category to put the channel in, or null for none. */
  parentId?: string | null;
  /** Where it is in the list. Starts at 0. */
  position?: number;
  /** Whether it is only for adults. */
  nsfw?: boolean;
  /** Seconds members have to wait between messages. 0 turns it off. */
  slowmode?: number;
  /** Voice channels: how many people can join. 0 means no limit. */
  userLimit?: number;
  /** Voice channels: the ID of a place from `client.fetchVoiceRegions()`. Null lets Discord choose. */
  voiceRegion?: string | null;
  /** Replaces all existing overwrites. */
  permissionOverwrites?: readonly PermissionOverwrite[];
  /**
   * Forum channels only: the tags people can put on posts, up to 20. Replaces all existing tags, so
   * include the ones from `channel.availableTags` that you want to keep.
   */
  availableTags?: readonly ForumTagOptions[];
  /** Forum channels only: whether people who pick several tags see posts with all of them, or with any. */
  tagFilter?: "all" | "any";
  /** Forum posts only: the IDs of the post's tags, up to 5. Replaces the existing ones. */
  tagIds?: readonly string[];
  /** Forum posts only: keep the post at the top. A forum has one pinned post. */
  pinned?: boolean;
  /** Threads only. */
  archived?: boolean;
  /** Threads only. */
  locked?: boolean;
  /** Shown in the server's audit log. */
  reason?: string;
}

export interface CreateChannelOptions extends Omit<EditChannelOptions, "archived" | "locked" | "tagIds" | "pinned"> {
  /** The name of the channel. */
  name: string;
  /** Default: "text". */
  type?: Exclude<ChannelType, `${string}Thread` | "dm" | "groupDM">;
}

export interface ThreadOptions {
  /** The name of the thread. */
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
  /** For forum channels. */
  tagIds?: readonly string[];
}

export interface MessageWaitOptions extends WaitOptions<[message: Message]> {
  /** Only accept messages from this user. */
  userId?: string;
}

/** The text below the name of a voice channel changed. */
export interface VoiceStatusChange {
  /** The ID of the channel. */
  channelId: string;
  /** The ID of the server. */
  guildId: string;
  /** Null if it was removed. */
  status: string | null;
}

/** Marks a channel whose details Discord leaves out, because the bot cannot see it. */
const HIDDEN_FLAG = 1 << 17;
/** Marks a post that stays at the top of its forum. */
const PINNED_FLAG = 1 << 1;

/** Discord sorts these three separately: text channels, voice channels and categories. */
function listOf({ type }: RawChannel): "text" | "voice" | "category" {
  return type === 4 ? "category" : type === 2 || type === 13 ? "voice" : "text";
}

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

  /** The ID of the channel. */
  get id(): string {
    return this.raw.id;
  }

  /** Null for types that Aypa does not know. Discord's number is in `raw.type`. */
  get type(): ChannelType | null {
    return channelTypeName(this.raw.type);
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

  /** The topic of the channel. */
  get topic(): string | null {
    return this.raw.topic ?? null;
  }

  /** The category, or for threads the channel they are in. */
  get parentId(): string | null {
    return this.raw.parent_id ?? null;
  }

  /** Where it is in the list. Starts at 0. */
  get position(): number {
    return this.raw.position ?? 0;
  }

  /** Whether it is only for adults. */
  get nsfw(): boolean {
    return this.raw.nsfw ?? false;
  }

  /** Seconds members have to wait between messages. 0 means that it is off. */
  get slowmode(): number {
    return this.raw.rate_limit_per_user ?? 0;
  }

  /** Voice channels: how many people can join. 0 means no limit. */
  get userLimit(): number {
    return this.raw.user_limit ?? 0;
  }

  /**
   * Whether the bot cannot see this channel. Discord then only tells its `id`, `type`, `position` and
   * `parentId`. The other details, including the name, are placeholders.
   */
  get hidden(): boolean {
    return ((this.raw.flags ?? 0) & HIDDEN_FLAG) !== 0;
  }

  /** Whether this is a thread or a forum post. */
  get isThread(): boolean {
    return this.raw.type >= 10 && this.raw.type <= 12;
  }

  /** Threads: whether it was closed or had no activity for a while. Someone writing in it opens it again. */
  get archived(): boolean {
    return this.raw.thread_metadata?.archived ?? false;
  }

  /** Threads: whether only moderators can open it again. */
  get locked(): boolean {
    return this.raw.thread_metadata?.locked ?? false;
  }

  /** Threads: when it was archived. Null if it is active. */
  get archivedAt(): Date | null {
    return this.archived ? new Date(this.raw.thread_metadata!.archive_timestamp) : null;
  }

  /** Threads: the ID of the user who started it. */
  get ownerId(): string | null {
    return this.raw.owner_id ?? null;
  }

  /** Forum posts: whether it stays at the top. */
  get pinned(): boolean {
    return ((this.raw.flags ?? 0) & PINNED_FLAG) !== 0;
  }

  /** Forum posts: the IDs of its tags. Their names are in the forum's `availableTags`. */
  get tagIds(): string[] {
    return this.raw.applied_tags ?? [];
  }

  /** Forum channels: whether people who pick several tags see posts with all of them, or with any. Null if nobody chose. */
  get tagFilter(): "all" | "any" | null {
    const { default_tag_setting: setting } = this.raw;
    return setting ? (setting === "match_all" ? "all" : "any") : null;
  }

  /** Forum channels: the tags people can put on posts. */
  get availableTags(): ForumTag[] {
    return (this.raw.available_tags ?? []).map(({ id, name, moderated, emoji_id, emoji_name }) => ({
      id,
      name,
      moderated,
      emoji: emoji_id || emoji_name ? emojiName({ id: emoji_id, name: emoji_name }) : null,
    }));
  }

  /**
   * What roles and members may do here, whatever their roles say. To give another channel the same settings, pass
   * them to its `edit()`. Empty for threads, which use those of their channel, and for channels that the bot cannot
   * see (`hidden`).
   */
  get permissionOverwrites(): Required<PermissionOverwrite>[] {
    return (this.raw.permission_overwrites ?? []).map(({ id, type, allow, deny }) => ({
      id,
      type: type === 0 ? "role" : "member",
      allow: BigInt(allow),
      deny: BigInt(deny),
    }));
  }

  /** Who is in this voice channel. Needs the `guildVoiceStates` intent and the server to be cached. */
  get voiceStates(): VoiceState[] {
    return [...(this.guild?.voiceStates.values() ?? [])].filter(({ channelId }) => channelId === this.id);
  }

  /**
   * The last messages by ID, the oldest first. Only those that were sent since the bot started. Empty
   * without `cache: { messages: 100 }`.
   */
  get messages(): ReadonlyMap<string, Message> {
    return this.#client.cache.messagesOf(this.id);
  }

  /**
   * A message that the bot remembers, also from your `cache.store`. It can be out of date if it changed
   * while the bot was offline. Undefined if nobody knows it: `client.fetchMessage()` asks Discord.
   */
  findMessage(id: string): Promise<Message | undefined> {
    return this.#client.cache.findMessage(this.id, id);
  }

  /** Voice channels: the ID of the place Discord runs it in. Null if Discord chooses. */
  get voiceRegion(): string | null {
    return this.raw.rtc_region ?? null;
  }

  /**
   * Announcement channels: posts what is published here in another channel too, also of another server.
   * Needs the `ManageWebhooks` permission there. To end it, delete the webhook this resolves with the ID of.
   */
  async addFollower(channelId: string, reason?: string): Promise<string> {
    const { webhook_id } = await this.#client.rest.post<{ webhook_id: string }>(`/channels/${this.id}/followers`, {
      body: { webhook_channel_id: channelId },
      reason,
    });
    return webhook_id;
  }

  /**
   * Makes the bot join this voice or stage channel, leaving the one it was in. For
   * soundboard sounds. To play other audio, use the voice plugin from "aypa/voice". It leaves when it loses its connection to Discord for longer.
   */
  async joinVoice({ muted = false }: { muted?: boolean } = {}): Promise<void> {
    await this.#client.setVoiceChannel(this.#server, this.id, { muted });
  }

  /** Makes the bot leave the voice channel it is in on this server. */
  async leaveVoice(): Promise<void> {
    await this.#client.setVoiceChannel(this.#server, null);
  }

  /**
   * Plays a sound from `guild.fetchSounds()` or `client.fetchDefaultSounds()` for everyone in this
   * voice channel. The bot has to be in it, see `joinVoice()`. Needs the `Speak` and `UseSoundboard`
   * permissions, and `UseExternalSounds` for sounds of other servers.
   */
  async playSound({ id, guildId }: { id: string; guildId?: string | null }): Promise<void> {
    await this.#client.rest.post(`/channels/${this.id}/send-soundboard-sound`, {
      body: { sound_id: id, source_guild_id: guildId ?? undefined },
    });
  }

  /**
   * Sets the text below the name of this voice channel, up to 500 characters. Null removes it. Needs
   * the `SetVoiceChannelStatus` permission, and `ManageChannels` if the bot is not in the channel.
   */
  async setVoiceStatus(status: string | null, reason?: string): Promise<void> {
    await this.#client.rest.put(`/channels/${this.id}/voice-status`, { body: { status }, reason });
  }

  /**
   * Makes this stage channel live. Needs the `ManageChannels`, `MuteMembers` and `MoveMembers` permissions.
   */
  async startStage(options: StageOptions): Promise<Stage> {
    const raw = await this.#client.rest.post<RawStageInstance>("/stage-instances", {
      body: stageBody(this.id, options),
      reason: options.reason,
    });
    return new Stage(this.#client, raw);
  }

  /** Fails with a `DiscordAPIError` if this stage channel is not live. */
  async fetchStage(): Promise<Stage> {
    return new Stage(this.#client, await this.#client.rest.get<RawStageInstance>(`/stage-instances/${this.id}`));
  }

  /** Shows that the bot is typing, for 10 seconds or until it sends a message. */
  async sendTyping(): Promise<void> {
    await this.#client.rest.post(`/channels/${this.id}/typing`);
  }

  /** Sends a message here. */
  send(message: string | ChannelMessageOptions): Promise<Message> {
    return this.#client.sendMessage(this.id, message);
  }

  /** Loads a message in this channel. */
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
    if (typeof message === "object" && message.voice) throw new AypaError("A forum post cannot start with a voice message. Send it into the post after that");
    const raw = await this.#client.rest.post<RawChannel & { message?: RawMessage }>(`/channels/${this.id}/threads`, {
      body: {
        ...threadBody(options),
        ...(message === undefined
          ? { type: options.private ? 12 : this.type === "announcement" ? 10 : 11 }
          : { message: messageBody(message, this.#client.allowedMentions), applied_tags: options.tagIds }),
      },
      files: message === undefined ? undefined : filesOf(message),
      reason: options.reason,
    });
    return new Channel(this.#client, raw);
  }

  /**
   * The archived threads of this channel or forum, the last archived first. For more, pass the last
   * `archivedAt` as `before`. Active threads are in `guild.channels`.
   */
  async fetchArchivedThreads(options: FetchArchivedThreadsOptions = {}): Promise<Channel[]> {
    const kind = options.private ? "private" : "public";
    const { threads } = await this.#client.rest.get<{ threads: RawChannel[] }>(`/channels/${this.id}/threads/archived/${kind}`, {
      query: { limit: options.limit, before: options.before?.toISOString() },
    });
    return threads.map((raw) => new Channel(this.#client, raw));
  }

  /**
   * Searches the threads of this channel or the posts of this forum, 25 at a time. New in Discord, so it may still change.
   */
  async searchThreads(options: SearchThreadsOptions = {}): Promise<{ threads: Channel[]; total: number }> {
    const { found, total } = await search("threads", () => this.#client.rest.get(`/channels/${this.id}/threads/search`, { query: searchThreadsQuery(options) }));
    return { threads: found.map((raw) => new Channel(this.#client, raw)), total };
  }

  /** Adds the bot to this thread. */
  async joinThread(): Promise<void> {
    await this.#client.rest.put(`/channels/${this.id}/thread-members/@me`);
  }

  /** Removes the bot from this thread. */
  async leaveThread(): Promise<void> {
    await this.#client.rest.delete(`/channels/${this.id}/thread-members/@me`);
  }

  /** Adds someone to this thread. */
  async addThreadMember(userId: string): Promise<void> {
    await this.#client.rest.put(`/channels/${this.id}/thread-members/${segment(userId)}`);
  }

  /** Needs the `ManageThreads` permission, unless the bot started this thread and it is private. */
  async removeThreadMember(userId: string): Promise<void> {
    await this.#client.rest.delete(`/channels/${this.id}/thread-members/${segment(userId)}`);
  }

  /** Who is in this thread, up to 100 at a time in order of user ID. Needs the `guildMembers` intent. */
  async fetchThreadMembers({ limit = 100, after }: { limit?: number; after?: string } = {}): Promise<Member[]> {
    const members = await this.#client.rest.get<(RawThreadMember & { member: RawMember })[]>(`/channels/${this.id}/thread-members`, {
      query: { with_member: true, limit, after },
    });
    return members.map(({ member }) => new Member(this.#client, this.guildId ?? "", member));
  }

  /**
   * A member's permissions in this channel, as Discord calculates them. If someone cannot see the channel
   * or connect to it, they have none of the others either. Set `implicit` to false to ignore that.
   */
  async fetchMemberPermissions(userId: string, options: { implicit?: boolean } = {}): Promise<bigint> {
    return this.#fetchPermissions(`member/${segment(userId)}`, options);
  }

  /** The permissions of a role together with @everyone in this channel. */
  async fetchRolePermissions(roleId: string, options: { implicit?: boolean } = {}): Promise<bigint> {
    return this.#fetchPermissions(`role/${segment(roleId)}`, options);
  }

  async #fetchPermissions(who: string, { implicit }: { implicit?: boolean }): Promise<bigint> {
    const { permissions } = await this.#client.rest.get<{ permissions: string }>(`/channels/${this.id}/permissions/${who}`, { query: { implicit } });
    return BigInt(permissions);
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

  /** Changes the channel. Only what you name changes. */
  async edit(options: EditChannelOptions): Promise<Channel> {
    const raw = await this.#client.rest.patch<RawChannel>(`/channels/${this.id}`, {
      body: { ...channelBody(options), flags: this.#flags(options.pinned) },
      reason: options.reason,
    });
    return new Channel(this.#client, raw);
  }

  /**
   * Changes what a role or member may do in this channel. Only the permissions that you name change, and nothing
   * changes for others. The server's own ID stands for @everyone. Needs the `ManageRoles` permission, and the bot
   * can only give and take what it has itself.
   */
  async setPermissions(id: string, { allow = 0n, deny = 0n, reset = 0n, reason }: SetPermissionsOptions): Promise<void> {
    const [allowed, denied, cleared] = [allow, deny, reset].map(resolvePermissions) as [bigint, bigint, bigint];
    if ((allowed & denied) | (allowed & cleared) | (denied & cleared)) throw new AypaError("A permission can only be in one of allow, deny and reset");
    this.#checkOverwrites();
    // Asked now, because Discord replaces all of them at once, and this channel may be from before the last change.
    const { permission_overwrites: overwrites = [] } = await this.#client.rest.get<RawChannel>(`/channels/${this.id}`);
    const old = overwrites.find((overwrite) => overwrite.id === id);
    const isRole = old ? old.type === 0 : await this.#isRole(id);
    const named = allowed | denied | cleared;
    await this.#client.rest.put(`/channels/${this.id}/permissions/${segment(id)}`, {
      body: {
        type: isRole ? 0 : 1,
        allow: String((BigInt(old?.allow ?? 0) & ~named) | allowed),
        deny: String((BigInt(old?.deny ?? 0) & ~named) | denied),
      },
      reason,
    });
  }

  /** Removes all settings of a role or member in this channel, so that only their roles decide. Needs the `ManageRoles` permission. */
  async clearPermissions(id: string, reason?: string): Promise<void> {
    this.#checkOverwrites();
    await this.#client.rest.delete(`/channels/${this.id}/permissions/${segment(id)}`, { reason });
  }

  async #isRole(id: string): Promise<boolean> {
    if (id === this.guildId || this.guild?.roles.has(id)) return true;
    if (this.guild?.members.has(id)) return false;
    // A role that was just created may not be cached yet.
    const roles = await this.#client.rest.get<{ id: string }[]>(`/guilds/${this.guildId}/roles`);
    return roles.some((role) => role.id === id);
  }

  #checkOverwrites(): void {
    if (!this.guildId || this.isThread) throw new AypaError("Only channels in a server have their own permissions. Threads use those of the channel they are in");
  }

  /**
   * Moves the channel right above another one, also into its category. Discord shows text channels
   * above voice channels, so both have to be of the same kind. Needs the `ManageChannels` permission.
   */
  moveAbove(channelId: string, reason?: string): Promise<void> {
    return this.#move(channelId, 0, reason);
  }

  /** Moves the channel right below another one. The same rules as for `moveAbove()` apply. */
  moveBelow(channelId: string, reason?: string): Promise<void> {
    return this.#move(channelId, 1, reason);
  }

  /** Deletes the channel. */
  async delete(reason?: string): Promise<void> {
    await this.#client.rest.delete(`/channels/${this.id}`, { reason });
  }

  /** Links to the channel when put in a message. */
  toString(): string {
    return `<#${this.id}>`;
  }

  async #move(otherId: string, offset: 0 | 1, reason?: string): Promise<void> {
    if (!this.guildId || this.isThread) throw new AypaError("Only channels in a server can be moved");
    const path = `/guilds/${this.guildId}/channels`;
    const channels = await this.#client.rest.get<RawChannel[]>(path);
    // Discord leaves out channels that the bot cannot see.
    const seen = new Set(channels.map(({ id }) => id));
    for (const { id, hidden, raw } of this.guild?.channels.values() ?? []) if (hidden && !seen.has(id)) channels.push(raw);

    const self = channels.find(({ id }) => id === this.id);
    const other = channels.find(({ id }) => id === otherId && id !== this.id);
    if (!self) throw new AypaError("This channel was deleted");
    if (!other) throw new AypaError(`There is no other channel with the ID "${otherId}" in this server`);
    if (listOf(self) !== listOf(other)) {
      throw new AypaError("Discord lists text channels, voice channels and categories separately, so they cannot be moved next to each other");
    }
    const parentId = other.parent_id ?? null;
    const siblings = channels
      .filter((channel) => listOf(channel) === listOf(other) && (channel.parent_id ?? null) === parentId)
      .map(({ id, position = 0 }) => ({ id, position }))
      .sort((a, b) => a.position - b.position || (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
    const order = siblings.filter(({ id }) => id !== this.id);
    order.splice(order.findIndex(({ id }) => id === otherId) + offset, 0, { id: this.id, position: self.position ?? 0 });
    const body: { id: string; position?: number; parent_id?: string | null }[] = positionsBody(order, siblings.map(({ position }) => position));
    if ((self.parent_id ?? null) !== parentId) {
      const own = body.find(({ id }) => id === this.id);
      if (own) own.parent_id = parentId;
      else body.push({ id: this.id, parent_id: parentId });
    }
    if (body.length) await this.#client.rest.patch(path, { body, reason });
  }

  get #server(): string {
    if (!this.guildId) throw new AypaError("Bots can only join voice channels in servers");
    return this.guildId;
  }

  /** The flags after pinning or unpinning, keeping the others. */
  #flags(pinned: boolean | undefined): number | undefined {
    const flags = this.raw.flags ?? 0;
    return pinned === undefined ? undefined : pinned ? flags | PINNED_FLAG : flags & ~PINNED_FLAG;
  }
}

export function threadBody({ name, autoArchive, slowmode }: ThreadOptions): object {
  return { name, auto_archive_duration: autoArchive, rate_limit_per_user: slowmode };
}

export function channelBody(options: EditChannelOptions & { type?: ChannelType }): object {
  return {
    name: options.name,
    type: options.type && channelTypeNumber(options.type),
    topic: options.topic,
    parent_id: options.parentId,
    position: options.position,
    nsfw: options.nsfw,
    rate_limit_per_user: options.slowmode,
    user_limit: options.userLimit,
    rtc_region: options.voiceRegion,
    available_tags: options.availableTags?.map(tagBody),
    default_tag_setting: options.tagFilter && (options.tagFilter === "all" ? "match_all" : "match_some"),
    applied_tags: options.tagIds,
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

function tagBody({ id, name, emoji, moderated }: ForumTagOptions): object {
  const own = emojiBody(emoji ?? undefined);
  return { id, name, moderated, emoji_id: own?.id ?? null, emoji_name: own && !own.id ? own.name : null };
}
