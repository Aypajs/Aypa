import type {
  APIAllowedMentions,
  APIAttachment,
  APIEmbed,
  APIMessage,
  APIMessageTopLevelComponent,
  GatewayMessageCreateDispatchData,
  RESTPostAPIChannelMessageJSONBody,
} from "discord-api-types/v10";
import type { Client } from "./client.js";
import type { FileUpload } from "./rest.js";
import { User } from "./user.js";

const DISCORD_EPOCH = 1420070400000n;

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
  content?: string;
  embeds?: APIEmbed[];
  components?: APIMessageTopLevelComponent[];
  /** Files to upload. When editing, these replace the existing attachments. */
  files?: readonly FileUpload[];
  allowedMentions?: AllowedMentions;
  /** Message flags bitfield. */
  flags?: number;
  /** ID of a message in the same channel to reply to. */
  replyTo?: string;
}

/** A Discord message. */
export class Message {
  readonly #client: Client;
  #author: User | undefined;

  constructor(
    client: Client,
    /** The data exactly as Discord sent it. */
    readonly raw: APIMessage & Partial<Pick<GatewayMessageCreateDispatchData, "guild_id" | "member">>,
  ) {
    this.#client = client;
  }

  get id(): string {
    return this.raw.id;
  }

  get channelId(): string {
    return this.raw.channel_id;
  }

  /** Null in direct messages. Discord also leaves it out of messages returned by `sendMessage`. */
  get guildId(): string | null {
    return this.raw.guild_id ?? null;
  }

  /** Empty for most messages unless the `messageContent` intent is enabled. */
  get content(): string {
    return this.raw.content;
  }

  get author(): User {
    return (this.#author ??= new User(this.raw.author));
  }

  get embeds(): APIEmbed[] {
    return this.raw.embeds;
  }

  get attachments(): APIAttachment[] {
    return this.raw.attachments;
  }

  get createdAt(): Date {
    return new Date(Number((BigInt(this.id) >> 22n) + DISCORD_EPOCH));
  }

  get editedAt(): Date | null {
    return this.raw.edited_timestamp ? new Date(this.raw.edited_timestamp) : null;
  }

  reply(message: string | MessageOptions): Promise<Message> {
    const options = typeof message === "string" ? { content: message } : message;
    return this.#client.sendMessage(this.channelId, { ...options, replyTo: this.id });
  }

  /** Only works on the bot's own messages. */
  edit(message: string | MessageOptions): Promise<Message> {
    return this.#client.editMessage(this.channelId, this.id, message);
  }

  delete(reason?: string): Promise<void> {
    return this.#client.deleteMessage(this.channelId, this.id, reason);
  }

  /** Reacts with a unicode emoji ("👍") or a custom one ("name:id"). */
  react(emoji: string): Promise<void> {
    return this.#client.addReaction(this.channelId, this.id, emoji);
  }
}

/** Converts Aypa's options to the request body Discord expects. */
export function messageBody(
  message: string | MessageOptions,
  defaults: AllowedMentions | undefined,
): RESTPostAPIChannelMessageJSONBody {
  const options = typeof message === "string" ? { content: message } : message;
  return {
    content: options.content,
    embeds: options.embeds,
    components: options.components,
    flags: options.flags,
    allowed_mentions: mentionBody({ ...defaults, ...options.allowedMentions }),
    message_reference: options.replyTo ? { message_id: options.replyTo } : undefined,
    attachments: options.files?.map((file, id) => ({ id, filename: file.name })),
  };
}

function mentionBody({ everyone = false, roles = true, users = true, repliedUser = true }: AllowedMentions) {
  const parse: string[] = [];
  if (everyone) parse.push("everyone");
  if (roles === true) parse.push("roles");
  if (users === true) parse.push("users");
  return {
    parse,
    roles: Array.isArray(roles) ? roles : undefined,
    users: Array.isArray(users) ? users : undefined,
    replied_user: repliedUser,
  } as APIAllowedMentions;
}
