import type { Client } from "../client.js";
import type { ClickHandler, CollectHandler, CollectOptions } from "../client/handlers.js";
import type { AddedReaction } from "../client/events.js";
import { emojiName, emojiSegment, sameEmoji } from "../components/emoji.js";
import { AypaError } from "../errors.js";
import type { ComponentInteraction } from "../interactions/component.js";
import { type FileUpload, fileName, type LocalFile } from "../rest/rest.js";
import { segment } from "../rest/route.js";
import type {
  RawAllowedMentions,
  RawAttachment,
  RawChannel,
  RawEmbed,
  RawForwardedMessage,
  RawMessage,
  RawMessageBody,
  RawMessageComponent,
  RawUser,
} from "../types/index.js";
import { Channel, threadBody, type ThreadOptions } from "./channel.js";
import type { Guild } from "./guild.js";
import { type MediaWarning, mediaWarnings } from "./media.js";
import { Member } from "./member.js";
import { type Poll, pollBody, type PollOptions, readPoll } from "./poll.js";
import { createdAt } from "./snowflake.js";
import { type MessageSticker, stickerURL } from "./sticker.js";
import { User } from "./user.js";
import { type VoiceMessage, voiceMessageParts } from "./voice-message.js";
import type { WaitOptions } from "../waiters.js";

/** Marks a message that is made of layout components. */
const LAYOUT_FLAG = 1 << 15;
/** The type of messages that reply to another one. */
const REPLY = 19;
const NO_PREVIEWS_FLAG = 1 << 2;
const SILENT_FLAG = 1 << 12;
const VOICE_FLAG = 1 << 13;

/** By Discord's number. */
const TYPES = {
  0: "default",
  1: "recipientAdd",
  2: "recipientRemove",
  3: "call",
  4: "channelName",
  5: "channelIcon",
  6: "pin",
  7: "join",
  8: "boost",
  9: "boostLevel1",
  10: "boostLevel2",
  11: "boostLevel3",
  12: "channelFollow",
  14: "discoveryLost",
  15: "discoveryBack",
  16: "discoveryFirstWarning",
  17: "discoveryLastWarning",
  18: "threadCreated",
  19: "reply",
  20: "slashCommand",
  21: "threadStart",
  22: "inviteReminder",
  23: "menuCommand",
  24: "autoMod",
  25: "roleSubscription",
  26: "productNeeded",
  27: "stageStart",
  28: "stageEnd",
  29: "stageSpeaker",
  31: "stageTopic",
  32: "appSubscription",
  36: "raidAlertsOn",
  37: "raidAlertsOff",
  38: "raidReport",
  39: "raidFalseAlarm",
  44: "purchase",
  46: "pollResult",
} as const;
/** What people and bots write themselves. */
const WRITTEN: readonly unknown[] = ["default", "reply", "slashCommand", "menuCommand"] satisfies MessageType[];

/** What kind of message it is. `"slashCommand"` and `"menuCommand"` are answers to commands. */
export type MessageType = (typeof TYPES)[keyof typeof TYPES];

/** How often people reacted with one emoji. */
export interface ReactionCount {
  /** The same format `react()` takes: a unicode emoji ("👍") or a custom one ("name:id"). */
  emoji: string;
  /** All reactions, including super reactions. */
  count: number;
  /** Only super reactions. */
  superCount: number;
  /** Whether the bot is one of them. */
  mine: boolean;
}

/** Who and what a message mentions. */
export interface Mentions {
  /** Whether it really notified @everyone or @here. */
  everyone: boolean;
  /** The users, and the author of the message that this one replies to if they were notified. */
  users: User[];
  /** The same with their server profiles. Empty for messages you send or fetch, because Discord leaves them out. */
  members: Member[];
  /** The IDs of the roles. */
  roleIds: string[];
  /** The IDs of the channels in the text. */
  channelIds: string[];
}

/** In Discord's order. The first one means the same as "dark". */
const THEME_MODES = [undefined, "dark", "light", "darker", "midnight"] as const;

/** Colors for Discord itself, which people can try out and use. */
export interface MessageTheme {
  /** 1 to 5 colors, such as `0x5865f2`. */
  colors: readonly number[];
  /** The direction of the colors, from 0 to 360. Default: 0. */
  angle?: number;
  /** How strong the colors are, from 0 to 100. Default: 50. */
  strength?: number;
  /** What the colors are put on. Default: "dark". */
  mode?: "dark" | "light" | "darker" | "midnight";
}

/** Which mentions in a message notify people. */
export interface AllowedMentions {
  /** Allow @everyone and @here. Default: false. */
  everyone?: boolean;
  /** Allow all role mentions, or only these role IDs. Default: true. */
  roles?: boolean | readonly string[];
  /** Allow all user mentions, or only these user IDs. Default: true. */
  users?: boolean | readonly string[];
  /** Ping the author of the message being replied to. Default: true. */
  repliedUser?: boolean;
}

export interface MessageOptions {
  /** The text. */
  content?: string;
  /** The embeds, which are boxes with a title, fields and pictures. */
  embeds?: RawEmbed[];
  /** The rows of buttons and menus. */
  components?: RawMessageComponent[];
  /**
   * Builds the whole message out of `text()`, `section()`, `container()` and other parts, including
   * rows of buttons. Replaces `content`, `embeds`, `components`, `poll` and `stickerIds`.
   */
  layout?: RawMessageComponent[];
  /** Files to upload, with their content or their path. When editing, these replace the existing attachments, unless `keepFiles` has them. */
  files?: readonly (FileUpload | LocalFile)[];
  /** Only for edits: the IDs of the `attachments` that stay. All others are removed. */
  keepFiles?: readonly string[];
  /** Lets people vote. Cannot be added to or changed in a message that was already sent. */
  poll?: PollOptions;
  /** IDs of up to 3 stickers of the same server. */
  stickerIds?: readonly string[];
  /** Who gets notified by mentions in the text. */
  allowedMentions?: AllowedMentions;
  /** Send it without a notification on phones and computers. Has no effect on edits. Default: false. */
  silent?: boolean;
  /** Leave out the previews of links. When editing, false brings them back. Default: false. */
  hidePreviews?: boolean;
  /** Send audio that plays in the chat. Has to be the only thing in the message. Not for webhooks and forum posts. */
  voice?: VoiceMessage;
  /** Message flags bitfield, for those without their own option. */
  flags?: number;
  /** ID of a message in the same channel to reply to. */
  replyTo?: string;
}

/** A message that is sent to a channel, and not as the answer to a command. */
export interface ChannelMessageOptions extends MessageOptions {
  /** Colors for Discord itself that people can use. Not together with a layout. */
  theme?: MessageTheme;
}

export interface FetchMessagesOptions {
  /** How many. More than 100 take several requests, and do not work with `around`. Default: 50. */
  limit?: number;
  /** Only messages sent before this message ID. */
  before?: string;
  /** Only messages sent after this message ID. */
  after?: string;
  /** Messages sent around this message ID. */
  around?: string;
}

export interface MessageClickOptions extends WaitOptions<[click: ComponentInteraction]> {
  /** Only accept clicks from this user. */
  userId?: string;
}

export interface ReactionWaitOptions extends WaitOptions<[reaction: AddedReaction]> {
  /** Only accept reactions from this user. */
  userId?: string;
  /** Only accept this unicode emoji ("👍") or custom one ("name:id"). */
  emoji?: string;
}

export interface ReactionCollectOptions extends ReactionWaitOptions {
  /** End earlier if nobody reacted for this many seconds. */
  idle?: number;
}

export interface MessageCollectOptions extends CollectOptions {
  /** Only accept clicks from this user. */
  userId?: string;
}

/** A Discord message. */
export class Message {
  readonly #client: Client;
  #author: User | undefined;
  #repliedTo: Message | undefined;
  #member: Member | undefined;

  constructor(
    client: Client,
    /** The data exactly as Discord sent it. */
    readonly raw: RawMessage,
  ) {
    this.#client = client;
  }

  /** The ID of the message. */
  get id(): string {
    return this.raw.id;
  }

  /** The ID of the channel. */
  get channelId(): string {
    return this.raw.channel_id;
  }

  /**
   * Null in direct messages. Discord leaves it out of messages you send or fetch, so for those it is
   * also null when the channel is not cached.
   */
  get guildId(): string | null {
    return this.raw.guild_id ?? this.channel?.guildId ?? null;
  }

  /**
   * A link to the message. In servers, messages you send or fetch only have the right one if the channel is
   * cached, see `guildId`.
   */
  get url(): string {
    return `https://discord.com/channels/${this.guildId ?? "@me"}/${this.channelId}/${this.id}`;
  }

  /** The channel, if it is cached. */
  get channel(): Channel | null {
    return this.#client.channels.get(this.channelId) ?? null;
  }

  /** The server, if it is cached. */
  get guild(): Guild | null {
    return this.#client.guilds.get(this.guildId ?? "") ?? null;
  }

  /** Empty for most messages unless the `messageContent` intent is enabled. */
  get content(): string {
    return this.raw.content;
  }

  /**
   * The text as people see it, with names in place of IDs: "@Anna" and not "<@123>". For logs, and to compare what
   * people wrote. IDs that the bot does not know stay as they are.
   */
  get cleanText(): string {
    const { mentions = [] } = this.raw;
    return this.content.replace(/<(?:(@[!&]?|#)(\d+)|(?:a?(:\w+:)|(\/[^:<>]+):)\d+)>/g, (all, kind: string | undefined, id: string, emoji: string | undefined, command: string | undefined) => {
      if (!kind) return emoji ?? command!;
      if (kind === "#") return named("#", this.#client.channels.get(id)?.name) ?? all;
      if (kind === "@&") return named("@", this.guild?.roles.get(id)?.name) ?? all;
      const user = mentions.find((one) => one.id === id);
      return named("@", user?.member?.nick ?? user?.global_name ?? user?.username) ?? all;
    });
  }

  /** Who sent it. */
  get author(): User {
    return (this.#author ??= new User(this.raw.author));
  }

  /**
   * The author's server profile. Null in direct messages, for webhooks, and for messages you send or
   * fetch, because Discord leaves it out of those.
   */
  get member(): Member | null {
    const { member, guild_id, author } = this.raw;
    if (!member || !guild_id) return null;
    return (this.#member ??= new Member(this.#client, guild_id, { ...member, user: author }));
  }

  /** The embeds, which are boxes with a title, fields and pictures. */
  get embeds(): RawEmbed[] {
    return this.raw.embeds;
  }

  /** The files that were sent with it. */
  get attachments(): RawAttachment[] {
    return this.raw.attachments;
  }

  /** What kind of message it is. Null for kinds that Aypa does not know. Discord's number is in `raw.type`. */
  get type(): MessageType | null {
    return TYPES[this.raw.type as keyof typeof TYPES] ?? null;
  }

  /** Whether Discord wrote it, for example because someone joined or boosted the server. */
  get system(): boolean {
    return !WRITTEN.includes(this.type);
  }

  /** Whether it is pinned in its channel. */
  get pinned(): boolean {
    return this.raw.pinned;
  }

  /** The ID of the webhook that sent it. Null for all others, also for a bot's answers to commands. */
  get webhookId(): string | null {
    const { webhook_id: id, application_id: appId } = this.raw;
    return id && id !== appId ? id : null;
  }

  /**
   * How often people reacted with each emoji. This is from when Discord sent the message, so fetch it again for the
   * numbers of now. `fetchReactions()` tells who it was.
   */
  get reactions(): ReactionCount[] {
    return (this.raw.reactions ?? []).map(({ emoji, count, count_details: details, me, me_burst: superMe }) => ({
      emoji: emojiName(emoji),
      count,
      superCount: details?.burst ?? 0,
      mine: me || (superMe ?? false),
    }));
  }

  /** Who and what it mentions. */
  get mentions(): Mentions {
    const { mention_everyone: everyone, mentions = [], mention_roles: roleIds = [], guild_id: guildId } = this.raw;
    return {
      everyone: everyone ?? false,
      users: mentions.map((raw) => new User(raw)),
      members: mentions.flatMap(({ member, ...user }) => (member && guildId ? new Member(this.#client, guildId, { ...member, user }) : [])),
      roleIds,
      channelIds: [...new Set([...this.content.matchAll(/<#(\d+)>/g)].map(([, id]) => id!))],
    };
  }

  /** The stickers that were sent with it. */
  get stickers(): MessageSticker[] {
    return (this.raw.sticker_items ?? []).map((raw) => ({ id: raw.id, name: raw.name, url: stickerURL(raw) }));
  }

  /** What Discord's own scan found in the images and videos. Can also arrive later, with `messageUpdate`. */
  get mediaWarnings(): MediaWarning[] {
    return [...new Set([...this.attachments, ...this.embeds].flatMap(mediaWarnings))];
  }

  /** The poll and its votes. Null if the message has none. */
  get poll(): Poll | null {
    return this.raw.poll ? readPoll(this.raw.poll) : null;
  }

  /** The colors that were shared with it. Null if there are none. */
  get theme(): Required<MessageTheme> | null {
    const { shared_client_theme: raw } = this.raw;
    if (!raw) return null;
    const colors = raw.colors.map((color) => Number.parseInt(color, 16));
    return { colors, angle: raw.gradient_angle, strength: raw.base_mix, mode: THEME_MODES[raw.base_theme ?? 0] ?? "dark" };
  }

  /**
   * The message that this one replies to. Null if this is no reply, if the other one was deleted, or if Discord left
   * it out. Then `repliedToId` may still have its ID.
   */
  get repliedTo(): Message | null {
    const { type, referenced_message: raw, guild_id } = this.raw;
    if (type !== REPLY || !raw) return null;
    return (this.#repliedTo ??= new Message(this.#client, { ...raw, guild_id }));
  }

  /** The ID of the message that this one replies to. Null if this is no reply. */
  get repliedToId(): string | null {
    return this.raw.type === REPLY ? (this.raw.message_reference?.message_id ?? null) : null;
  }

  /** Who used the command, button or form that this message answers. Null if it is no such answer. */
  get usedBy(): User | null {
    const { user } = this.raw.interaction_metadata ?? {};
    return user ? new User(user) : null;
  }

  /** The copied message, if this one was forwarded. */
  get forwarded(): RawForwardedMessage | null {
    return this.raw.message_snapshots?.[0]?.message ?? null;
  }

  /** When it was sent. */
  get createdAt(): Date {
    return createdAt(this.id);
  }

  /** When it was last edited. Null if never. */
  get editedAt(): Date | null {
    return this.raw.edited_timestamp ? new Date(this.raw.edited_timestamp) : null;
  }

  /** Answers the message. */
  reply(message: string | ChannelMessageOptions): Promise<Message> {
    const options = typeof message === "string" ? { content: message } : message;
    return this.#client.sendMessage(this.channelId, { ...options, replyTo: this.id });
  }

  /** Only works on the bot's own messages. */
  edit(message: string | MessageOptions): Promise<Message> {
    return this.#client.editMessage(this.channelId, this.id, message);
  }

  /**
   * Hides the previews of links, or shows them again. Also works on messages of others, which needs the
   * `ManageMessages` permission.
   */
  async hidePreviews(hidden = true): Promise<Message> {
    const flags = this.raw.flags ?? 0;
    const body = { flags: hidden ? flags | NO_PREVIEWS_FLAG : flags & ~NO_PREVIEWS_FLAG };
    return new Message(this.#client, await this.#client.rest.patch<RawMessage>(this.#path, { body }));
  }

  /** Deletes the message. */
  delete(reason?: string): Promise<void> {
    return this.#client.deleteMessage(this.channelId, this.id, reason);
  }

  /** Sends a copy of the message to another channel. The bot has to be able to read the message. */
  async forward(channelId: string): Promise<Message> {
    const raw = await this.#client.rest.post<RawMessage>(`/channels/${segment(channelId)}/messages`, {
      body: { message_reference: { type: 1, channel_id: this.channelId, message_id: this.id } },
    });
    return new Message(this.#client, raw);
  }

  /** Sends a message in an announcement channel on to all channels that follow it. */
  async publish(): Promise<Message> {
    return new Message(this.#client, await this.#client.rest.post(`${this.#path}/crosspost`));
  }

  /** Reacts with a unicode emoji ("👍") or a custom one ("name:id"). */
  react(emoji: string): Promise<void> {
    return this.#client.addReaction(this.channelId, this.id, emoji);
  }

  /** Removes the bot's own reaction, or another user's. */
  async removeReaction(emoji: string, userId = "@me"): Promise<void> {
    const user = userId === "@me" ? userId : segment(userId);
    await this.#client.rest.delete(`${this.#path}/reactions/${emojiSegment(emoji)}/${user}`);
  }

  /** Removes everyone's reactions, or only those with one emoji. Needs the `ManageMessages` permission. */
  async clearReactions(emoji?: string): Promise<void> {
    await this.#client.rest.delete(`${this.#path}/reactions${emoji === undefined ? "" : `/${emojiSegment(emoji)}`}`);
  }

  /** The users who reacted with an emoji, up to 100 at a time in order of user ID. */
  async fetchReactions(emoji: string, { limit = 100, after }: { limit?: number; after?: string } = {}): Promise<User[]> {
    const users = await this.#client.rest.get<RawUser[]>(`${this.#path}/reactions/${emojiSegment(emoji)}`, {
      query: { limit, after },
    });
    return users.map((raw) => new User(raw));
  }

  /** The users who voted for an answer of the poll, up to 100 at a time in order of user ID. */
  async fetchVoters(answerId: number, { limit = 100, after }: { limit?: number; after?: string } = {}): Promise<User[]> {
    const path = `/channels/${this.channelId}/polls/${this.id}/answers/${answerId}`;
    const { users } = await this.#client.rest.get<{ users: RawUser[] }>(path, { query: { limit, after } });
    return users.map((raw) => new User(raw));
  }

  /** Ends the poll now. Only works on the bot's own polls. */
  async endPoll(): Promise<Message> {
    return new Message(this.#client, await this.#client.rest.post(`/channels/${this.channelId}/polls/${this.id}/expire`));
  }

  /** Pins the message in its channel. */
  async pin(reason?: string): Promise<void> {
    await this.#client.rest.put(`/channels/${this.channelId}/messages/pins/${this.id}`, { reason });
  }

  /** Takes the message off the pinned ones. */
  async unpin(reason?: string): Promise<void> {
    await this.#client.rest.delete(`/channels/${this.channelId}/messages/pins/${this.id}`, { reason });
  }

  /** Starts a thread from this message. */
  async startThread(options: ThreadOptions): Promise<Channel> {
    const raw = await this.#client.rest.post<RawChannel>(`${this.#path}/threads`, {
      body: threadBody(options),
      reason: options.reason,
    });
    return new Channel(this.#client, raw);
  }

  /**
   * Waits for someone to use a button or menu on this message. Resolves with undefined if nobody does
   * within `seconds`, 60 by default. The click does not reach handlers from `client.component()`.
   */
  waitForClick({ seconds, userId, filter }: MessageClickOptions = {}): Promise<ComponentInteraction | undefined> {
    return this.#client.waiters.wait<[ComponentInteraction]>(`click:${this.id}`, {
      seconds,
      filter: (click) => (userId === undefined || click.user.id === userId) && (!filter || filter(click)),
    });
  }

  /**
   * Runs a function for every click on a button or menu of this message, for 60 seconds unless you set `seconds`.
   * Resolves with all clicks once that is over, or once the function calls `stop()`. The clicks do not reach
   * handlers from `client.component()`.
   */
  collectClicks(handler: ClickHandler, { seconds, idle, userId, filter }: MessageCollectOptions = {}): Promise<ComponentInteraction[]> {
    return this.#client.collectClicks(this.id, handler, {
      seconds,
      idle,
      filter: (click) => (userId === undefined || click.user.id === userId) && (!filter || filter(click)),
    });
  }

  /**
   * Waits for someone to react to this message. Reactions from bots are ignored. Resolves with undefined if nobody
   * does within `seconds`, 60 by default. Needs the `guildMessageReactions` or `directMessageReactions` intent.
   */
  waitForReaction({ seconds, ...options }: ReactionWaitOptions = {}): Promise<AddedReaction | undefined> {
    return this.#client.waitFor("reactionAdd", { seconds, filter: this.#reactions(options) });
  }

  /**
   * Runs a function for every reaction to this message, for 60 seconds unless you set `seconds`. Reactions from bots
   * are ignored. Resolves with all of them once that is over, or once the function calls `stop()`. Needs the
   * `guildMessageReactions` or `directMessageReactions` intent.
   */
  collectReactions(handler: CollectHandler<AddedReaction>, { seconds, idle, ...options }: ReactionCollectOptions = {}): Promise<AddedReaction[]> {
    return this.#client.collectEvent("reactionAdd", handler, { seconds, idle, filter: this.#reactions(options) });
  }

  /** Decides which reactions to this message count. */
  #reactions({ userId, emoji, filter }: ReactionWaitOptions): (reaction: AddedReaction) => boolean {
    return (reaction) =>
      reaction.messageId === this.id &&
      !this.#client.isMe(reaction.userId) &&
      !reaction.member?.user.bot &&
      (userId === undefined || reaction.userId === userId) &&
      (emoji === undefined || sameEmoji(reaction.emoji, emoji)) &&
      (!filter || filter(reaction));
  }

  get #path(): string {
    return `/channels/${this.channelId}/messages/${this.id}`;
  }
}

function named(sign: string, name: string | null | undefined): string | undefined {
  return name ? sign + name : undefined;
}

export function filesOf(message: string | MessageOptions): MessageOptions["files"] {
  if (typeof message === "string") return undefined;
  return message.voice ? [voiceMessageParts(message.voice).file] : message.files;
}

/** Converts Aypa's options to the request body Discord expects. `editing` is for messages that already exist. */
export function messageBody(
  message: string | MessageOptions,
  defaults: AllowedMentions | undefined,
  editing = false,
): RawMessageBody {
  const options = typeof message === "string" ? { content: message } : message;
  const { layout, voice, hidePreviews, keepFiles } = options;
  if (keepFiles && !editing) throw new AypaError("`keepFiles` is only for edits, because a new message has no files yet");
  if ("theme" in options && options.theme) {
    throw new AypaError("Discord only takes a theme in a new message to a channel, not in edits, webhooks, forum posts or answers to commands");
  }
  if (voice) {
    if (editing) throw new AypaError("Discord cannot turn a message into a voice message. Send a new one");
    if (layout || options.content || options.embeds?.length || options.components?.length || options.files?.length || options.poll || options.stickerIds?.length) {
      throw new AypaError("A voice message cannot have anything else in it. Send the rest in another message");
    }
  }
  if (layout && (options.content || options.embeds?.length || options.components?.length)) {
    throw new AypaError("A message with a layout cannot have content, embeds or components. Put them in the layout");
  }
  if (layout && (options.poll || options.stickerIds?.length)) {
    throw new AypaError("A message with a layout cannot have a poll or stickers. Send them in another message");
  }
  const overflows = options.components?.some((part) => part.type === 1 && part.components.some(({ type }) => type === 25));
  if (overflows && !editing && !((options.flags ?? 0) & LAYOUT_FLAG)) {
    throw new AypaError("Overflow menus only work in a layout. Use layout instead of components");
  }
  // Discord refuses to turn a message into a layout while it still has these.
  const cleared = layout && editing ? null : undefined;
  const added = (layout ? LAYOUT_FLAG : 0) | (hidePreviews ? NO_PREVIEWS_FLAG : 0) | (options.silent && !editing ? SILENT_FLAG : 0) | (voice ? VOICE_FLAG : 0);
  // Without a flag, an edit leaves the previews as they are.
  const flags = added || (editing && hidePreviews === false) ? (options.flags ?? 0) | added : options.flags;
  return {
    content: layout ? cleared : options.content,
    embeds: layout ? cleared : options.embeds,
    components: layout ?? options.components,
    flags,
    allowed_mentions: mentionBody({ ...defaults, ...options.allowedMentions }),
    message_reference: options.replyTo ? { message_id: options.replyTo } : undefined,
    poll: options.poll && pollBody(options.poll),
    sticker_ids: options.stickerIds,
    attachments: voice ? [voiceMessageParts(voice).attachment as { id: number; filename: string }] : attachmentsOf(options.files, keepFiles),
  };
}

/** Discord removes the files that are not in this list. */
function attachmentsOf(files: MessageOptions["files"], kept: readonly string[] | undefined): RawMessageBody["attachments"] {
  if (!files && !kept) return undefined;
  return [...(kept ?? []).map((id) => ({ id })), ...(files ?? []).map((file, id) => ({ id, filename: fileName(file), description: file.description, is_spoiler: file.spoiler }))];
}

/** The body for a new message in a channel, which can have more than others. */
export function channelMessageBody(message: string | ChannelMessageOptions, defaults: AllowedMentions | undefined): RawMessageBody {
  if (typeof message === "string" || !message.theme) return messageBody(message, defaults);
  const { theme, ...options } = message;
  if (options.layout || options.voice) throw new AypaError("A theme cannot be in a message with a layout or a voice message. Send it in another one");
  const { colors, angle = 0, strength = 50, mode = "dark" } = theme;
  if (!colors.length || colors.length > 5) throw new AypaError(`A theme has 1 to 5 colors, got ${colors.length}`);
  if (!THEME_MODES.includes(mode)) throw new AypaError(`Unknown theme mode "${mode}". Use one of: ${THEME_MODES.filter(Boolean).join(", ")}`);
  return {
    ...messageBody(options, defaults),
    shared_client_theme: {
      colors: colors.map((color) => color.toString(16).padStart(6, "0")),
      gradient_angle: angle,
      base_mix: strength,
      base_theme: THEME_MODES.indexOf(mode),
    },
  };
}

function mentionBody({
  everyone = false,
  roles = true,
  users = true,
  repliedUser = true,
}: AllowedMentions): RawAllowedMentions {
  const parse: RawAllowedMentions["parse"] = [];
  if (everyone) parse.push("everyone");
  if (roles === true) parse.push("roles");
  if (users === true) parse.push("users");
  return {
    parse,
    roles: typeof roles === "object" ? [...roles] : undefined,
    users: typeof users === "object" ? [...users] : undefined,
    replied_user: repliedUser,
  };
}
