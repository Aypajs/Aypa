import type { RawChannel } from "./channel.js";
import type { RawMessageComponent } from "./component.js";
import type { RawEmoji } from "./guild.js";
import type { RawPartialMember, RawUser } from "./user.js";

export interface RawEmbed {
  title?: string;
  description?: string;
  url?: string;
  /** ISO 8601 date. */
  timestamp?: string;
  /** For example `0x5865f2`. */
  color?: number;
  footer?: { text: string; icon_url?: string };
  image?: { url: string; width?: number; height?: number };
  thumbnail?: { url: string; width?: number; height?: number };
  author?: { name: string; url?: string; icon_url?: string };
  fields?: { name: string; value: string; inline?: boolean }[];
  /** Only on received embeds. */
  video?: { url?: string; width?: number; height?: number };
  /** Only on received embeds. */
  provider?: { name?: string; url?: string };
  /** Only on received embeds. */
  flags?: number;
}

export interface RawAttachment {
  id: string;
  filename: string;
  title?: string;
  description?: string;
  content_type?: string;
  /** In bytes. */
  size: number;
  url: string;
  proxy_url: string;
  width?: number | null;
  height?: number | null;
  ephemeral?: boolean;
  duration_secs?: number;
  waveform?: string;
  flags?: number;
}

export interface RawReaction {
  count: number;
  count_details: { burst: number; normal: number };
  me: boolean;
  me_burst: boolean;
  emoji: RawEmoji;
  burst_colors: string[];
}

export interface RawPoll {
  question: { text?: string };
  answers: { answer_id: number; poll_media: { text?: string; emoji?: RawEmoji } }[];
  expiry: string | null;
  allow_multiselect: boolean;
  layout_type: number;
  results?: {
    is_finalized: boolean;
    answer_counts: { id: number; count: number; me_voted: boolean }[];
  };
}

/** The body for a new poll. */
export interface RawPollBody {
  question: { text: string };
  answers: { poll_media: { text: string; emoji?: { id?: string; name?: string } } }[];
  /** In hours. */
  duration?: number;
  allow_multiselect?: boolean;
}

export interface RawMessageReference {
  /** 0 for a reply, 1 for a forwarded message. */
  type?: number;
  message_id?: string;
  channel_id?: string;
  guild_id?: string;
}

/** The copy that a forwarded message contains. It does not say who wrote the original. */
export interface RawForwardedMessage {
  content: string;
  timestamp: string;
  edited_timestamp: string | null;
  mentions: RawUser[];
  mention_roles: string[];
  attachments: RawAttachment[];
  embeds: RawEmbed[];
  components?: RawMessageComponent[];
  sticker_items?: { id: string; name: string; format_type: number }[];
  flags?: number;
  type: number;
}

/** Colors for Discord itself that someone shares. */
export interface RawSharedTheme {
  /** Hexadecimal, such as "5865F2". */
  colors: string[];
  /** From 0 to 360. */
  gradient_angle: number;
  /** From 0 to 100. */
  base_mix: number;
  /** 1 for dark, 2 for light, 3 for darker, 4 for midnight. */
  base_theme?: number | null;
}

export interface RawMessage {
  id: string;
  channel_id: string;
  /** Only in gateway events, for messages in a server. */
  guild_id?: string;
  /** Only in gateway events, for messages in a server. */
  member?: RawPartialMember;
  author: RawUser;
  /** Who caused this message, if not the author. For example, who added the bot that joined. */
  actor?: RawUser;
  content: string;
  timestamp: string;
  edited_timestamp: string | null;
  tts: boolean;
  mention_everyone: boolean;
  /** With their server profiles in events. */
  mentions: (RawUser & { member?: RawPartialMember })[];
  mention_roles: string[];
  attachments: RawAttachment[];
  embeds: RawEmbed[];
  components?: RawMessageComponent[];
  reactions?: RawReaction[];
  sticker_items?: { id: string; name: string; format_type: number }[];
  poll?: RawPoll;
  pinned: boolean;
  webhook_id?: string;
  /** 0 for a normal message, 19 for a reply. */
  type: number;
  application_id?: string;
  /** For answers to commands, clicks and forms. */
  interaction_metadata?: {
    id: string;
    /** 2 for a command, 3 for a button or menu, 5 for a form. */
    type: number;
    user?: RawUser;
    authorizing_integration_owners: Record<string, string>;
    /** The ID of the first answer, for the ones after it. */
    original_response_message_id?: string;
    target_user?: RawUser;
    target_message_id?: string;
  };
  flags?: number;
  message_reference?: RawMessageReference;
  /** Set on forwarded messages. */
  message_snapshots?: { message: RawForwardedMessage }[];
  /** The message this one replies to. Null if it was deleted. */
  referenced_message?: RawMessage | null;
  thread?: RawChannel;
  position?: number;
  shared_client_theme?: RawSharedTheme;
}

/** The body for sending or editing a message. */
export interface RawMessageBody {
  content?: string | null;
  embeds?: RawEmbed[] | null;
  components?: RawMessageComponent[];
  flags?: number;
  allowed_mentions?: RawAllowedMentions;
  message_reference?: { message_id: string; fail_if_not_exists?: boolean };
  sticker_ids?: readonly string[];
  poll?: RawPollBody;
  /** New files have the number of the file, and the ones to keep have their ID. */
  attachments?: { id: number | string; filename?: string; description?: string; is_spoiler?: boolean; duration_secs?: number; waveform?: string }[];
  /** Only in new messages in a channel. */
  shared_client_theme?: RawSharedTheme;
}

export interface RawAllowedMentions {
  parse?: ("everyone" | "roles" | "users")[];
  roles?: string[];
  users?: string[];
  replied_user?: boolean;
}
