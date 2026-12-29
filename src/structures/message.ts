import type { Client } from "../client.js";
import { emojiSegment } from "../components/emoji.js";
import { AypaError } from "../errors.js";
import type { ComponentInteraction } from "../interactions/component.js";
import type { FileUpload } from "../rest/rest.js";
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
  /** Files to upload. When editing, these replace the existing attachments. */
  files?: readonly FileUpload[];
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
  /** From 1 to 100. Default: 50. */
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

  get #path(): string {
    return `/channels/${this.channelId}/messages/${this.id}`;
  }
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
  const { layout, voice, hidePreviews } = options;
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
    attachments: voice ? [voiceMessageParts(voice).attachment as { id: number; filename: string }] : options.files?.map((file, id) => ({ id, filename: file.name })),
  };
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
