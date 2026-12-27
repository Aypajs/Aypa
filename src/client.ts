import { EventEmitter } from "node:events";
import type { Server } from "node:http";
import { Cache } from "./cache.js";
import type { CommandOption } from "./commands/options.js";
import { findCommandId, type RawCommand, sameCommands } from "./commands/compare.js";
import { loadFolder } from "./commands/folder.js";
import { type CommandInfo, Commands, type MessageCommand, type SlashCommand, type UserCommand } from "./commands/registry.js";
import { emojiName, emojiSegment } from "./components/emoji.js";
import { AypaError, DiscordAPIError, UserError } from "./errors.js";
import type { DisconnectInfo } from "./gateway/gateway.js";
import { type IntentName, Intents, resolveIntents } from "./gateway/intents.js";
import { type Shard, shardOf, type ShardOptions, Shards } from "./gateway/shards.js";
import { presenceBody, type StatusOptions } from "./gateway/status.js";
import { AutocompleteInteraction } from "./interactions/autocomplete.js";
import type { ReplyOptions } from "./interactions/base.js";
import { CommandInteraction } from "./interactions/command.js";
import { ComponentInteraction } from "./interactions/component.js";
import type { Interaction } from "./interactions/index.js";
import { FormInteraction } from "./interactions/form.js";
import { serve, type SignatureCheck, signatureCheck } from "./interactions/web.js";
import type { Plugin } from "./plugin.js";
import { Rest, type RestOptions } from "./rest/rest.js";
import { segment } from "./rest/route.js";
import { AuditLogEntry } from "./structures/audit-log.js";
import { type AutoModAction, readAutoModAction } from "./structures/auto-mod.js";
import { Channel, type DeletedThread, type VoiceStatusChange } from "./structures/channel.js";
import { AppEmoji, Emoji, type EmojiChange, emojiCreateBody, type EmojiOptions } from "./structures/emoji.js";
import { Guild } from "./structures/guild.js";
import { imageData } from "./structures/image.js";
import { type DeletedInvite, Invite, inviteCode } from "./structures/invite.js";
import { Member } from "./structures/member.js";
import {
  type AllowedMentions,
  type FetchMessagesOptions,
  filesOf,
  Message,
  messageBody,
  type MessageOptions,
} from "./structures/message.js";
import type { Role } from "./structures/role.js";
import { ScheduledEvent } from "./structures/scheduled-event.js";
import { linkedRoleBody, type LinkedRoleField, linkedRoleFieldBody, type LinkedRoleOptions, readLinkedRoleField } from "./structures/linked-role.js";
import {
  type FetchPurchasesOptions,
  Product,
  Purchase,
  Subscription,
  SUBSCRIPTION_GROUP,
  type TestPurchaseOptions,
} from "./structures/shop.js";
import { type DeletedSound, Sound } from "./structures/sound.js";
import { Template } from "./structures/template.js";
import { Stage } from "./structures/stage.js";
import { Sticker, type StickerChange } from "./structures/sticker.js";
import { User } from "./structures/user.js";
import type { VoiceChange } from "./structures/voice.js";
import type {
  GatewayPacket,
  RawChannel,
  RawEmoji,
  RawEntitlement,
  RawGuild,
  RawGuildTemplate,
  RawInteraction,
  RawInvite,
  RawMember,
  RawMessage,
  RawSku,
  RawSound,
  RawSubscription,
  RawUser,
} from "./types/index.js";
import { Waiters, type WaitOptions } from "./waiters.js";

/** Events that never arrive without one of these intents. @internal */
export const NEEDED_INTENTS: { [K in keyof ClientEvents]?: readonly IntentName[] } = {
  messageCreate: ["guildMessages", "directMessages"],
  messageUpdate: ["guildMessages", "directMessages"],
  messageDelete: ["guildMessages", "directMessages"],
  guildAdd: ["guilds"],
  guildUpdate: ["guilds"],
  guildRemove: ["guilds"],
  channelCreate: ["guilds"],
  channelUpdate: ["guilds"],
  channelDelete: ["guilds"],
  threadCreate: ["guilds"],
  threadUpdate: ["guilds"],
  threadDelete: ["guilds"],
  roleCreate: ["guilds"],
  roleUpdate: ["guilds"],
  roleDelete: ["guilds"],
  memberAdd: ["guildMembers"],
  memberUpdate: ["guildMembers"],
  memberRemove: ["guildMembers"],
  banAdd: ["guildModeration"],
  banRemove: ["guildModeration"],
  reactionAdd: ["guildMessageReactions", "directMessageReactions"],
  reactionRemove: ["guildMessageReactions", "directMessageReactions"],
  reactionsClear: ["guildMessageReactions", "directMessageReactions"],
  typingStart: ["guildMessageTyping", "directMessageTyping"],
  pinsUpdate: ["guilds", "directMessages"],
  voiceStatusUpdate: ["guilds"],
  stageStart: ["guilds"],
  stageUpdate: ["guilds"],
  stageEnd: ["guilds"],
  stickersUpdate: ["guildExpressions"],
  soundCreate: ["guildExpressions"],
  soundUpdate: ["guildExpressions"],
  soundDelete: ["guildExpressions"],
  voiceChange: ["guildVoiceStates"],
  pollVoteAdd: ["guildMessagePolls", "directMessagePolls"],
  pollVoteRemove: ["guildMessagePolls", "directMessagePolls"],
  inviteCreate: ["guildInvites"],
  inviteDelete: ["guildInvites"],
  emojisUpdate: ["guildExpressions"],
  scheduledEventCreate: ["guildScheduledEvents"],
  scheduledEventUpdate: ["guildScheduledEvents"],
  scheduledEventDelete: ["guildScheduledEvents"],
  auditLogEntry: ["guildModeration"],
  autoModAction: ["autoModerationExecution"],
};

/** How long to wait for the next server at the start. Servers with an outage never arrive. */
const GUILD_TIMEOUT = 5_000;
/** The type of the command that opens an Activity. */
const ENTRY_POINT = 4;
/** Seconds until giving up on joining a voice channel. Discord does not say when it refuses. */
const VOICE_TIMEOUT = 10;
/** Stands for the channel when Discord only says that the bot joined one. */
const ANY_CHANNEL = "*";
/** When to answer a web request at the latest. Discord gives up after 3 seconds. */
const WEB_TIMEOUT = 2_500;

export interface ClientOptions {
  /** Which events to receive: intent names, or a raw bitfield. Only optional with a `publicKey`. */
  intents?: readonly IntentName[] | number;
  /**
   * The bot's public key from the Discord developer portal. Needed for `listen()` and
   * `handleRequest()`, which work without a connection to Discord.
   */
  publicKey?: string | undefined;
  /** Default mention rules for every message. `@everyone` is off unless allowed here or per message. */
  allowedMentions?: AllowedMentions;
  /**
   * What people see when a command, button or form fails. Return nothing to show nothing. By default,
   * they see the message of a `UserError`, and "Something went wrong" for all other errors.
   */
  errorReply?: ErrorReply;
  /** Remember servers, channels and roles. Needs the `guilds` intent. Default: true. */
  cache?: boolean;
  /** How many connections to use. Only bots in many servers need more than one. Default: "auto". */
  shards?: ShardOptions;
  rest?: RestOptions;
}

interface RawApplicationOwner {
  owner?: { id: string };
  team?: { owner_user_id: string; members: { role: string; membership_state: number; user: { id: string } }[] } | null;
}

/** The state of team members who accepted the invitation. */
const JOINED = 2;

interface VoiceStateOptions {
  muted?: boolean;
  deaf?: boolean;
}

/** Turns an error into a message for the person who used the command, button or form. */
export type ErrorReply = (
  error: Error,
  interaction: CommandInteraction | ComponentInteraction | FormInteraction,
) => string | ReplyOptions | null | undefined | void;

/** Discord's error codes for an interaction that is unknown, answered already or too old. */
const CANNOT_REPLY: ReadonlySet<unknown> = new Set([10015, 10062, 40060, 50027]);

const defaultErrorReply: ErrorReply = (error) =>
  error instanceof UserError ? error.message : "Something went wrong. Please try again later.";

export interface DeletedMessage {
  id: string;
  channelId: string;
  /** Null in direct messages. */
  guildId: string | null;
}

/** A user who left, was kicked or banned, or whose ban was lifted. */
export interface GuildUser {
  guildId: string;
  user: User;
}

export interface RemovedGuild {
  id: string;
  /** Undefined if it was not cached. */
  guild: Guild | undefined;
}

export interface DeletedRole {
  id: string;
  guildId: string;
  /** Undefined if it was not cached. */
  role: Role | undefined;
}

export interface Reaction {
  userId: string;
  channelId: string;
  messageId: string;
  /** Null in direct messages. */
  guildId: string | null;
  /** The same format `react()` takes: a unicode emoji ("👍") or a custom one ("name:id"). */
  emoji: string;
}

export interface AddedReaction extends Reaction {
  /** Who reacted. Null in direct messages. */
  member: Member | null;
}

export interface EditProfileOptions {
  /** Discord only allows a few changes per hour. */
  username?: string;
  /** A PNG, JPEG, GIF or WebP image. Null removes it. */
  avatar?: Uint8Array | null;
  /** A PNG, JPEG, GIF or WebP image. Null removes it. */
  banner?: Uint8Array | null;
  /** The "About me" text, up to 400 characters. */
  bio?: string;
}

/** All reactions of a message were removed, or all with one emoji. */
export interface ClearedReactions {
  channelId: string;
  messageId: string;
  /** Null in direct messages. */
  guildId: string | null;
  /** Null if all of them were removed. */
  emoji: string | null;
}

export interface Typing {
  userId: string;
  channelId: string;
  /** Null in direct messages. */
  guildId: string | null;
  /** Null in direct messages. */
  member: Member | null;
}

export interface PinsChange {
  channelId: string;
  /** Null in direct messages. */
  guildId: string | null;
  /** When the newest pinned message was pinned. Null if there is none. */
  lastPinnedAt: Date | null;
}

export interface PollVote {
  userId: string;
  channelId: string;
  messageId: string;
  /** Null in direct messages. */
  guildId: string | null;
  /** The `id` of an answer in `message.poll`. */
  answerId: number;
}

export interface ClientEvents {
  /** The bot is online and its servers are loaded. Emitted again if Discord starts a new session after a disconnect. */
  ready: [];
  /** The bot was added to a server. */
  guildAdd: [guild: Guild];
  /** `old` is undefined if the server was not cached. */
  guildUpdate: [guild: Guild, old: Guild | undefined];
  /** The bot was removed from a server, or the server was deleted. */
  guildRemove: [guild: RemovedGuild];
  /** Someone joined a server. Needs the `guildMembers` intent. */
  memberAdd: [member: Member];
  /** A member's nickname, roles, timeout or profile changed. Needs the `guildMembers` intent. */
  memberUpdate: [member: Member];
  /** Someone left a server or was removed. Needs the `guildMembers` intent. */
  memberRemove: [member: GuildUser];
  /** Needs the `guildModeration` intent. */
  banAdd: [ban: GuildUser];
  /** Needs the `guildModeration` intent. */
  banRemove: [ban: GuildUser];
  channelCreate: [channel: Channel];
  /** `old` is undefined if the channel was not cached. */
  channelUpdate: [channel: Channel, old: Channel | undefined];
  channelDelete: [channel: Channel];
  /** Someone started a thread, or made a post in a forum. */
  threadCreate: [thread: Channel];
  /** Also when a thread is archived or opened again. `old` is undefined if the thread was not cached, like archived ones. */
  threadUpdate: [thread: Channel, old: Channel | undefined];
  threadDelete: [thread: DeletedThread];
  roleCreate: [role: Role];
  /** `old` is undefined if the role was not cached. */
  roleUpdate: [role: Role, old: Role | undefined];
  roleDelete: [role: DeletedRole];
  /** Needs the `guildMessageReactions` or `directMessageReactions` intent. */
  reactionAdd: [reaction: AddedReaction];
  /** Needs the `guildMessageReactions` or `directMessageReactions` intent. */
  reactionRemove: [reaction: Reaction];
  /** Needs the `guildMessageReactions` or `directMessageReactions` intent. */
  reactionsClear: [reactions: ClearedReactions];
  /** Someone bought something from the bot, or got it for free. */
  purchaseCreate: [purchase: Purchase];
  /** Usually because a subscription has ended. */
  purchaseUpdate: [purchase: Purchase];
  /** Discord gave the money back, or a test purchase was deleted. */
  purchaseDelete: [purchase: Purchase];
  subscriptionCreate: [subscription: Subscription];
  /** For example, it was renewed or canceled. */
  subscriptionUpdate: [subscription: Subscription];
  subscriptionDelete: [subscription: Subscription];
  /** Someone started typing. Needs the `guildMessageTyping` or `directMessageTyping` intent. */
  typingStart: [typing: Typing];
  /** A message was pinned or unpinned. */
  pinsUpdate: [change: PinsChange];
  /**
   * Someone joined, left or moved between voice channels, or was muted, started streaming and so on.
   * Compare the `channelId` of `before` and `after` to tell them apart. Needs the `guildVoiceStates` intent.
   */
  voiceChange: [change: VoiceChange];
  /** The text below the name of a voice channel changed. */
  voiceStatusUpdate: [change: VoiceStatusChange];
  /** A stage channel went live. */
  stageStart: [stage: Stage];
  stageUpdate: [stage: Stage];
  stageEnd: [stage: Stage];
  /** Needs the `guildMessagePolls` or `directMessagePolls` intent. */
  pollVoteAdd: [vote: PollVote];
  /** Needs the `guildMessagePolls` or `directMessagePolls` intent. */
  pollVoteRemove: [vote: PollVote];
  /** Needs the `guildInvites` intent and the `ManageChannels` permission. */
  inviteCreate: [invite: Invite];
  /** Needs the `guildInvites` intent and the `ManageChannels` permission. */
  inviteDelete: [invite: DeletedInvite];
  /** Emojis were added, changed or removed. Needs the `guildExpressions` intent. */
  emojisUpdate: [change: EmojiChange];
  /** Stickers were added, changed or removed. Needs the `guildExpressions` intent. */
  stickersUpdate: [change: StickerChange];
  /** Needs the `guildExpressions` intent. */
  soundCreate: [sound: Sound];
  /** Needs the `guildExpressions` intent. */
  soundUpdate: [sound: Sound];
  /** Needs the `guildExpressions` intent. */
  soundDelete: [sound: DeletedSound];
  /** Needs the `guildScheduledEvents` intent. */
  scheduledEventCreate: [event: ScheduledEvent];
  /** Also when an event starts or ends. Needs the `guildScheduledEvents` intent. */
  scheduledEventUpdate: [event: ScheduledEvent];
  /** Needs the `guildScheduledEvents` intent. */
  scheduledEventDelete: [event: ScheduledEvent];
  /** Something was added to a server's audit log. Needs the `guildModeration` intent and the `ViewAuditLog` permission. */
  auditLogEntry: [entry: AuditLogEntry];
  /**
   * An AutoMod rule did something, such as blocking a message. Emitted once for each action, so a rule
   * that blocks and alerts emits it twice. Needs the `autoModerationExecution` intent and the
   * `ManageGuild` permission.
   */
  autoModAction: [action: AutoModAction];
  messageCreate: [message: Message];
  messageUpdate: [message: Message];
  /** Emitted once per message, also for bulk deletes. */
  messageDelete: [message: DeletedMessage];
  /** Any interaction, before its registered handler runs. Useful for logging or handling everything yourself. */
  interactionCreate: [interaction: Interaction];
  /** Every gateway event exactly as Discord sent it, including ones Aypa has no event for. */
  raw: [packet: GatewayPacket];
  /** The connection was lost. Aypa reconnects by itself when `reconnecting` is true. */
  disconnect: [info: DisconnectInfo];
  /** A fatal connection error, or anything thrown by one of your event handlers. */
  error: [error: Error];
}

/** Events that `client.waitFor()` can wait for. */
export type WaitableEvent = Exclude<keyof ClientEvents, "ready" | "error">;

/** Receives an interaction and, for IDs registered with a "*", the part the "*" stands for. */
export type InteractionHandler<T> = (interaction: T, rest: string) => unknown;

/** A Discord bot. */
export class Client extends EventEmitter<ClientEvents> {
  /** Direct access to every Discord API endpoint. */
  readonly rest: Rest;
  readonly #shards: Shards;
  /** @internal */
  declare readonly allowedMentions: AllowedMentions | undefined;
  /** @internal */
  declare readonly waiters: Waiters;
  readonly #intents: number;
  readonly #cache: Cache;
  /** Whether Discord sends the bot's servers, and they are kept. */
  readonly #loadsGuilds: boolean;
  /** Every server the bot is in. */
  #guildIds = new Set<string>();
  /** Set while `connect()` opens the connections. */
  #starting: object | undefined;
  /** Set between Discord's READY and the arrival of the last server. */
  #loading:
    | { ids: Set<string>; timer: NodeJS.Timeout; resolve?: () => void; reject?: (error: Error) => void }
    | undefined;
  /** Checks web requests. Only set with a public key. */
  readonly #signed: SignatureCheck | undefined;
  #server: Server | undefined;
  readonly #errorReply: ErrorReply;
  readonly #commands = new Commands();
  readonly #components = new Map<string, InteractionHandler<ComponentInteraction>>();
  readonly #forms = new Map<string, InteractionHandler<FormInteraction>>();
  #user: User | undefined;
  #owners: Promise<ReadonlySet<string>> | undefined;
  readonly #plugins = new Map<string, Plugin<unknown>>();
  /** The commands on Discord by server ID, or undefined for those in every server. */
  readonly #published = new Map<string | undefined, RawCommand[]>();

  constructor(token: string | undefined, options: ClientOptions) {
    // Sends rejections from async event handlers to the "error" event.
    super({ captureRejections: true });
    const clean = typeof token === "string" ? token.trim().replace(/^Bot\s+/i, "") : "";
    if (!clean) throw new AypaError("A bot token is required. Is your environment variable set?");
    if (options && "publicKey" in options && !options.publicKey) throw new AypaError("The public key is missing");
    const intents = options?.publicKey && options.intents === undefined ? 0 : resolveIntents(options?.intents);
    this.#signed = options.publicKey === undefined ? undefined : signatureCheck(options.publicKey);
    // Not enumerable, so logging a client stays readable.
    Object.defineProperty(this, "allowedMentions", { value: options.allowedMentions });
    Object.defineProperty(this, "waiters", { value: new Waiters() });
    this.#intents = intents;
    this.#errorReply = options.errorReply ?? defaultErrorReply;
    const cache = options.cache ?? true;
    this.#cache = new Cache(this, cache, (intents & Intents.guildVoiceStates) !== 0);
    this.#loadsGuilds = cache && (intents & Intents.guilds) !== 0;
    this.rest = new Rest(clean, options.rest);
    this.#shards = new Shards(clean, intents, options.shards ?? "auto", this.rest, {
      dispatch: (packet, shard) => this.#dispatch(packet, shard),
      disconnect: (info) => {
        if (!info.reconnecting) this.#loaded(new AypaError(`Disconnected before the bot was ready: ${info.reason}`));
        this.#emit("disconnect", info);
        if (!info.reconnecting) this.waiters.cancelAll();
      },
      error: (error) => this.emit("error", error),
    });
  }

  /** The bot's own user. Available once `connect()` has finished. */
  get user(): User {
    if (!this.#user) throw new AypaError("client.user is not available until the client is ready");
    return this.#user;
  }

  /** The servers the bot is in, by ID. Filled once `connect()` has finished. Empty without the `guilds` intent. */
  get guilds(): ReadonlyMap<string, Guild> {
    return this.#cache.guilds;
  }

  /** The channels and active threads of all servers, by ID. Filled like `guilds`. */
  get channels(): ReadonlyMap<string, Channel> {
    return this.#cache.channels;
  }

  /** Connects to Discord. Resolves when the bot is ready, rejects if it cannot log in. */
  async connect(): Promise<void> {
    if (this.#shards.running) throw new AypaError("The client is already connected or connecting");
    const start = (this.#starting = {});
    try {
      await this.#shards.connect();
    } catch (error) {
      if (this.#starting === start) this.#loaded(error as Error);
      throw error;
    } finally {
      if (this.#starting === start) this.#starting = undefined;
    }
    this.#checkLoaded();
    const loading = this.#loading;
    if (loading) await new Promise<void>((resolve, reject) => Object.assign(loading, { resolve, reject }));
  }

  /**
   * Starts a web server for Discord to send commands, clicks and forms to, instead of `connect()`. Set
   * its public address as "Interactions Endpoint URL" in the developer portal. Needs the `publicKey`
   * option. Stop it with `close()`.
   */
  async listen(port: number): Promise<Server> {
    this.#needKey("listen()");
    if (this.#server) throw new AypaError("The client is already listening");
    const server = await serve(port, (request) => this.handleRequest(request));
    this.#server = server;
    return server;
  }

  /**
   * Handles one web request from Discord, for when you already have a web server or use a host without
   * one. Needs the `publicKey` option, and the request's body exactly as it arrived. Hosts that stop
   * your code after the answer have a `waitUntil` function. Pass it on to let handlers finish.
   */
  async handleRequest(request: Request, options: { waitUntil?: (work: Promise<unknown>) => void } = {}): Promise<Response> {
    const signed = this.#needKey("handleRequest()");
    if (request.method !== "POST") return new Response(null, { status: 405 });
    const body = await request.text();
    // Discord tests this from time to time with wrong signatures.
    if (!signed(request.headers, body)) return new Response(null, { status: 401 });
    const raw = JSON.parse(body) as RawInteraction | { type: 1 };
    if (raw.type === 1) return Response.json({ type: 1 });
    // Handlers answer the same way as with a connection. Discord then expects an empty 202 here.
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, WEB_TIMEOUT);
      const work = this.#interaction(raw, () => {
        clearTimeout(timer);
        resolve();
      });
      options.waitUntil?.(work);
    });
    return new Response(null, { status: 202 });
  }

  /** Disconnects and stops reconnecting, and stops the web server. Anything that is still waiting gets undefined. */
  close(): void {
    for (const plugin of this.#plugins.values()) plugin.close?.();
    this.#server?.close();
    this.#server = undefined;
    this.#shards.close();
    this.#loaded(new AypaError("The client was closed before it was ready"));
    this.waiters.cancelAll();
  }

  /**
   * Sets the bot's status and the text under its name, replacing the previous one. Works at any
   * time, also before `connect()`, and is kept when the bot reconnects.
   */
  setStatus(status: StatusOptions): void {
    this.#shards.setPresence(presenceBody(status));
  }

  /**
   * Waits for an event and resolves with its first argument. Resolves with undefined if nothing
   * passes the filter in time, which is 60 seconds unless you set `seconds`.
   */
  async waitFor<K extends WaitableEvent>(
    event: K,
    options: WaitOptions<ClientEvents[K]> = {},
  ): Promise<ClientEvents[K][0] | undefined> {
    const needed = NEEDED_INTENTS[event];
    if (needed && !needed.some((name) => this.#intents & Intents[name])) {
      throw new AypaError(`Discord only sends ${event} with the ${needed.join(" or ")} intent`);
    }
    return this.waiters.wait<ClientEvents[K]>(`event:${event}`, options);
  }

  /**
   * Loads all JavaScript and TypeScript files in one or more folders and their subfolders. Each file
   * exports a `command()`, an `event()`, a function that gets the client, or a list of these as
   * default. Files and folders that start with "_" are left out. Use a URL for a path relative to your
   * file: `new URL("./commands", import.meta.url)`. A text is relative to where the bot was started.
   */
  async load(...folders: (string | URL)[]): Promise<void> {
    for (const folder of folders) await loadFolder(this, folder);
  }

  /** Adds a plugin, and returns what it offers: `const audio = client.use(voice())`. */
  use<T>(plugin: Plugin<T>): T {
    if (this.#plugins.has(plugin.name)) throw new AypaError(`The plugin "${plugin.name}" is already in use`);
    const result = plugin.setup(this);
    this.#plugins.set(plugin.name, plugin);
    return result;
  }

  /** Whether the bot has this intent, for plugins that need one. */
  hasIntent(name: IntentName): boolean {
    return (this.#intents & Intents[name]) !== 0;
  }

  /** Registers a command. Discord only shows it to users after `syncCommands()`. */
  command<const O extends Record<string, CommandOption> = {}>(command: SlashCommand<O>): this;
  command(command: UserCommand | MessageCommand): this;
  command(command: SlashCommand<{}> | UserCommand | MessageCommand): this {
    this.#commands.add(command);
    return this;
  }

  /** The registered commands, for example for a help command. */
  get commands(): readonly CommandInfo[] {
    return this.#commands.list();
  }

  /**
   * Whether someone owns the bot, or is in the team that does and not limited to reading. Asks Discord
   * once, so restart the bot after changing the team.
   */
  async isOwner(userId: string): Promise<boolean> {
    this.#owners ??= fetchOwners(this.rest);
    try {
      return (await this.#owners).has(userId);
    } catch (error) {
      // Tries again the next time.
      this.#owners = undefined;
      throw error;
    }
  }

  /**
   * Handles buttons and select menus with this ID. End the ID with "*" to match everything that
   * starts with it: `"vote:*"` handles `"vote:yes"` and passes `"yes"` as the second argument.
   */
  component(id: string, handler: InteractionHandler<ComponentInteraction>): this {
    register(this.#components, id, handler);
    return this;
  }

  /** Handles submitted forms with this ID. Supports "*" like `component()`. */
  form(id: string, handler: InteractionHandler<FormInteraction>): this {
    register(this.#forms, id, handler);
    return this;
  }

  /**
   * Makes the commands on Discord the same as the registered ones, for one server or, without `guildId`,
   * for all of them. Only sends something if there is a difference, so you can call it on every start.
   * Resolves with whether there was one. Commands that are not registered are removed. Works without
   * connecting. Commands with `userInstall` only work outside the server without a `guildId`.
   */
  async syncCommands({ guildId }: { guildId?: string } = {}): Promise<boolean> {
    const body = this.#commands.body(guildId === undefined);
    if (!body.length) throw new AypaError("There are no commands to sync. Register them with client.command() first");
    const { path, commands } = await this.#fetchCommands(guildId);
    // Discord makes this one for bots that have an Activity, and refuses lists without it.
    const entryPoints = commands.filter(({ type }) => type === ENTRY_POINT);
    // Commands in one server do not have these settings, but Discord may still send defaults.
    const current = commands.filter(({ type }) => type !== ENTRY_POINT);
    const theirs = guildId === undefined ? current : current.map(({ contexts: _, integration_types: __, ...command }) => command);
    if (sameCommands(body, theirs)) return false;
    this.#published.set(guildId, await this.rest.put<RawCommand[]>(path, { body: [...body, ...entryPoints] }));
    return true;
  }

  /**
   * A clickable command for messages: `Try ${await client.mentionCommand("tag add")}`. Works for slash
   * commands that are on Discord, see `syncCommands()`.
   */
  async mentionCommand(name: string, { guildId }: { guildId?: string } = {}): Promise<string> {
    // Something else may have published it since, such as a deploy script.
    const id = findCommandId(this.#published.get(guildId) ?? [], name) ?? findCommandId((await this.#fetchCommands(guildId)).commands, name);
    if (id) return `</${name}:${id}>`;
    const where = guildId === undefined ? "Discord. If it is only in one server, pass its guildId" : "Discord for this server";
    throw new AypaError(`There is no slash command "${name}" on ${where}. Publish commands with client.syncCommands()`);
  }

  /** Changes the bot's name and pictures everywhere. For one server, use `guild.editBotProfile()`. */
  async editProfile({ username, avatar, banner, bio }: EditProfileOptions): Promise<User> {
    if (bio !== undefined) await this.rest.patch("/applications/@me", { body: { description: bio } });
    const body = { username, avatar: avatar && imageData(avatar), banner: banner && imageData(banner) };
    const changes = Object.values(body).some((value) => value !== undefined);
    const user = new User(changes ? await this.rest.patch<RawUser>("/users/@me", { body }) : await this.rest.get<RawUser>("/users/@me"));
    if (this.#user) this.#user = user;
    return user;
  }

  /** The bot's own emojis, which it can use in every server. */
  async fetchEmojis(): Promise<AppEmoji[]> {
    const path = `${await this.#application()}/emojis`;
    const { items } = await this.rest.get<{ items: RawEmoji[] }>(path);
    return items.map((raw) => new AppEmoji(this, path, raw));
  }

  /** Adds an emoji that the bot can use in every server. A bot can have up to 2000. */
  async createEmoji(options: Pick<EmojiOptions, "name" | "image">): Promise<AppEmoji> {
    const body = emojiCreateBody(options);
    const path = `${await this.#application()}/emojis`;
    return new AppEmoji(this, path, await this.rest.post<RawEmoji>(path, { body }));
  }

  /** The soundboard sounds that Discord has for everyone. Play one with `channel.playSound()`. */
  async fetchDefaultSounds(): Promise<Sound[]> {
    const sounds = await this.rest.get<RawSound[]>("/soundboard-default-sounds");
    return sounds.map((raw) => new Sound(this, raw));
  }

  /** What the bot sells. */
  async fetchProducts(): Promise<Product[]> {
    const products = await this.rest.get<RawSku[]>(`${await this.#application()}/skus`);
    return products.filter(({ type }) => type !== SUBSCRIPTION_GROUP).map((raw) => new Product(raw));
  }

  /** What people and servers have bought, up to 100 at a time. In a command, use `interaction.hasProduct()` instead. */
  async fetchPurchases({ userId, guildId, productIds, ended = false, limit, before, after }: FetchPurchasesOptions = {}): Promise<Purchase[]> {
    const purchases = await this.rest.get<RawEntitlement[]>(`${await this.#application()}/entitlements`, {
      // Unlike elsewhere, this list is one text with commas.
      query: { user_id: userId, guild_id: guildId, sku_ids: productIds?.join(","), exclude_ended: !ended, limit, before, after },
    });
    return purchases.map((raw) => new Purchase(this, raw));
  }

  /** Gives someone a product for free, to try what buying it does. Take it back with `purchase.delete()`. */
  async createTestPurchase({ productId, userId, guildId }: TestPurchaseOptions): Promise<Purchase> {
    if ((userId === undefined) === (guildId === undefined)) throw new AypaError("A test purchase needs either a userId or a guildId");
    const body = { sku_id: productId, owner_id: userId ?? guildId, owner_type: guildId === undefined ? 2 : 1 };
    return new Purchase(this, await this.rest.post<RawEntitlement>(`${await this.#application()}/entitlements`, { body }));
  }

  /** Someone's payments for a subscription. */
  async fetchSubscriptions(productId: string, userId: string): Promise<Subscription[]> {
    const subscriptions = await this.rest.get<RawSubscription[]>(`/skus/${segment(productId)}/subscriptions`, { query: { user_id: userId } });
    return subscriptions.map((raw) => new Subscription(raw));
  }

  /** Looks up a server template by its code or link. */
  async fetchTemplate(template: string): Promise<Template> {
    const code = template.trim().replace(/^.*\//, "");
    return new Template(this, await this.rest.get<RawGuildTemplate>(`/guilds/templates/${segment(code)}`));
  }

  /** What server admins can require for a linked role. */
  async fetchLinkedRoleFields(): Promise<LinkedRoleField[]> {
    const fields = await this.rest.get<Parameters<typeof readLinkedRoleField>[0][]>(`${await this.#application()}/role-connections/metadata`);
    return fields.map(readLinkedRoleField);
  }

  /** Sets what server admins can require for a linked role, up to 5 fields. Replaces all existing ones. */
  async setLinkedRoleFields(fields: readonly LinkedRoleField[]): Promise<void> {
    await this.rest.put(`${await this.#application()}/role-connections/metadata`, { body: fields.map(linkedRoleFieldBody) });
  }

  /**
   * Tells Discord about someone's account on your website, which decides whether they get a linked role.
   * The access token comes from logging in with Discord there, with the `role_connections.write` scope.
   */
  async setLinkedRole(accessToken: string, options: LinkedRoleOptions): Promise<void> {
    await this.rest.put(`/users/@me${await this.#application()}/role-connection`, { body: linkedRoleBody(options), accessToken });
  }

  async sendMessage(channelId: string, message: string | MessageOptions): Promise<Message> {
    const raw = await this.rest.post<RawMessage>(`/channels/${segment(channelId)}/messages`, {
      body: messageBody(message, this.allowedMentions),
      files: filesOf(message),
    });
    return new Message(this, raw);
  }

  /** Only works on the bot's own messages. */
  async editMessage(channelId: string, messageId: string, message: string | MessageOptions): Promise<Message> {
    const raw = await this.rest.patch<RawMessage>(`/channels/${segment(channelId)}/messages/${segment(messageId)}`, {
      body: messageBody(message, this.allowedMentions, true),
      files: filesOf(message),
    });
    return new Message(this, raw);
  }

  async deleteMessage(channelId: string, messageId: string, reason?: string): Promise<void> {
    await this.rest.delete(`/channels/${segment(channelId)}/messages/${segment(messageId)}`, { reason });
  }

  /** Sends a direct message. Fails if the user does not accept them. */
  async sendDirectMessage(userId: string, message: string | MessageOptions): Promise<Message> {
    const channel = await this.rest.post<RawChannel>("/users/@me/channels", { body: { recipient_id: userId } });
    return this.sendMessage(channel.id, message);
  }

  async fetchMessage(channelId: string, messageId: string): Promise<Message> {
    return new Message(this, await this.rest.get(`/channels/${segment(channelId)}/messages/${segment(messageId)}`));
  }

  /** Newest first. */
  async fetchMessages(channelId: string, options: FetchMessagesOptions = {}): Promise<Message[]> {
    const messages = await this.rest.get<RawMessage[]>(`/channels/${segment(channelId)}/messages`, {
      query: { ...options },
    });
    return messages.map((raw) => new Message(this, raw));
  }

  /** Deletes any number of messages. Discord refuses this for messages older than two weeks. */
  async deleteMessages(channelId: string, messageIds: readonly string[], reason?: string): Promise<void> {
    const ids = [...new Set(messageIds)];
    for (let i = 0; i < ids.length; i += 100) {
      const messages = ids.slice(i, i + 100);
      // Discord's bulk endpoint takes 2 to 100 messages.
      if (messages.length === 1) await this.deleteMessage(channelId, messages[0]!, reason);
      else await this.rest.post(`/channels/${segment(channelId)}/messages/bulk-delete`, { body: { messages }, reason });
    }
  }

  async fetchUser(userId: string): Promise<User> {
    return new User(await this.rest.get<RawUser>(`/users/${segment(userId)}`));
  }

  /** Asks Discord for a channel. Use `channels` instead if it is cached. */
  async fetchChannel(channelId: string): Promise<Channel> {
    return new Channel(this, await this.rest.get<RawChannel>(`/channels/${segment(channelId)}`));
  }

  /** Asks Discord for a server, without its channels. Use `guilds` instead if it is cached. */
  async fetchGuild(guildId: string): Promise<Guild> {
    const raw = await this.rest.get<RawGuild & { approximate_member_count?: number }>(`/guilds/${segment(guildId)}`, {
      query: { with_counts: true },
    });
    return new Guild(this, raw, undefined, raw.approximate_member_count);
  }

  /** Looks up an invite by its code or link. Fails with a `DiscordAPIError` if it does not work anymore. */
  async fetchInvite(invite: string): Promise<Invite> {
    const path = `/invites/${segment(inviteCode(invite))}`;
    return new Invite(this, await this.rest.get<RawInvite>(path, { query: { with_counts: true } }));
  }

  /** Reacts with a unicode emoji ("👍") or a custom one ("name:id"). */
  async addReaction(channelId: string, messageId: string, emoji: string): Promise<void> {
    await this.rest.put(
      `/channels/${segment(channelId)}/messages/${segment(messageId)}/reactions/${emojiSegment(emoji)}/@me`,
    );
  }

  /** Asks Discord to change the bot's voice channel in a server. @internal */
  sendVoiceState(guildId: string, channelId: string | null, { muted = false, deaf = false }: VoiceStateOptions): void {
    this.#shards.request(guildId, 4, { guild_id: guildId, channel_id: channelId, self_mute: muted, self_deaf: deaf });
  }

  /** Joins, changes or leaves the voice channel of a server. @internal */
  async setVoiceChannel(guildId: string, channelId: string | null, options: VoiceStateOptions = {}): Promise<void> {
    this.sendVoiceState(guildId, channelId, options);
    if (channelId === null) return;
    const joined = await this.waiters.wait<[string]>(`voice:${guildId}`, {
      seconds: VOICE_TIMEOUT,
      filter: (id) => id === channelId || id === ANY_CHANNEL,
    });
    if (!joined) throw new AypaError("Discord did not let the bot join the voice channel. Is it full, or is the Connect permission missing?");
  }

  /** @internal */
  isMe(userId: string): boolean {
    return this.#user?.id === userId;
  }

  #needKey(name: string): SignatureCheck {
    if (!this.#signed) throw new AypaError(`${name} needs the "publicKey" option`);
    return this.#signed;
  }

  /** Emits an event, sending anything a handler throws to "error" so it cannot break the connection. */
  #emit<K extends Exclude<keyof ClientEvents, "error">>(event: K, ...args: ClientEvents[K]): void {
    try {
      (this.emit as (event: K, ...args: ClientEvents[K]) => boolean).call(this, event, ...args);
    } catch (error) {
      this.#report(error);
    }
    this.waiters.offer(`event:${event}`, ...args);
  }

  /** Resolves when the handler is done. `onResponse` is called when the person got the first answer. */
  async #interaction(raw: RawInteraction, onResponse?: () => void): Promise<void> {
    try {
      await this.#route(raw, onResponse);
    } catch (error) {
      // Nobody waits for this promise, so an error would stop the process.
      this.#report(error);
    }
  }

  async #route(raw: RawInteraction, onResponse?: () => void): Promise<void> {
    const context = { client: this, allowedMentions: this.allowedMentions, onResponse };
    switch (raw.type) {
      case 2: {
        const interaction = new CommandInteraction(context, raw);
        this.#emit("interactionCreate", interaction);
        return this.#run(() => this.#commands.run(interaction), interaction);
      }
      case 3: {
        const interaction = new ComponentInteraction(context, raw);
        this.#emit("interactionCreate", interaction);
        // Code that is waiting for this click goes before the registered handlers.
        if (this.waiters.claim(`click:${raw.message.id}`, interaction)) return;
        return this.#run(() => route(this.#components, interaction), interaction);
      }
      case 4: {
        const interaction = new AutocompleteInteraction(context, raw);
        this.#emit("interactionCreate", interaction);
        return this.#run(() => this.#commands.autocomplete(interaction));
      }
      case 5: {
        const interaction = new FormInteraction(context, raw);
        this.#emit("interactionCreate", interaction);
        if (this.waiters.claim(`form:${interaction.customId}`, interaction)) return;
        return this.#run(() => route(this.#forms, interaction), interaction);
      }
    }
  }

  async #fetchCommands(guildId?: string): Promise<{ path: string; commands: RawCommand[] }> {
    const path = `${await this.#application()}${guildId === undefined ? "" : `/guilds/${segment(guildId)}`}/commands`;
    const commands = await this.rest.get<RawCommand[]>(path, { query: { with_localizations: true } });
    this.#published.set(guildId, commands);
    return { path, commands };
  }

  async #application(): Promise<string> {
    const { id } = await this.rest.get<{ id: string }>("/applications/@me");
    return `/applications/${id}`;
  }

  /** Runs a handler. If it throws, that goes to "error", unless it is a message for the user, and the user gets a reply. */
  async #run(handler: () => unknown, interaction?: CommandInteraction | ComponentInteraction | FormInteraction): Promise<void> {
    try {
      await handler();
    } catch (error) {
      const forUser = error instanceof UserError;
      if (!forUser || !interaction) this.#report(error);
      // Someone who already got an answer does not need to know that something failed after it.
      if (!interaction || (interaction.answered && !forUser)) return;
      try {
        const message = this.#errorReply(toError(error), interaction);
        if (message) await interaction.notify(message);
      } catch (failure) {
        // The interaction may have run out or been answered elsewhere, which is often why the handler failed.
        const expected = failure instanceof DiscordAPIError && CANNOT_REPLY.has(failure.code);
        if (forUser || !expected) this.#report(failure);
      }
    }
  }

  #report(error: unknown): void {
    this.emit("error", toError(error));
  }

  #dispatch(packet: GatewayPacket, shard: Shard): void {
    // The cache is brought up to date first, so that every listener sees the new state.
    const emit = this.#apply(packet, shard);
    this.#emit("raw", packet);
    emit?.();
  }

  /** Updates the client's own state, and returns what to do once "raw" has been emitted. */
  #apply(packet: GatewayPacket, shard: Shard): (() => void) | undefined {
    const cache = this.#cache;
    switch (packet.t) {
      case "READY": {
        this.#user = new User(packet.d.user);
        const ids = new Set(packet.d.guilds.map(({ id }) => id));
        // The servers of other connections are not in the list.
        const isGone = (id: string) => !ids.has(id) && shardOf(id, shard.total) === shard.id;
        for (const id of this.#guildIds) if (isGone(id)) this.#guildIds.delete(id);
        for (const id of ids) this.#guildIds.add(id);
        for (const id of cache.guilds.keys()) if (isGone(id)) cache.removeGuild(id);
        return () => this.#load(ids);
      }

      case "GUILD_CREATE": {
        if (packet.d.unavailable) return () => this.#arrived(packet.d.id);
        const guild = cache.addGuild(packet.d);
        // Discord also sends this for every server at the start, and after an outage.
        const added = !this.#guildIds.has(guild.id);
        this.#guildIds.add(guild.id);
        return () => {
          if (added) this.#emit("guildAdd", guild);
          this.#arrived(guild.id);
        };
      }
      case "GUILD_UPDATE": {
        const old = cache.guilds.get(packet.d.id);
        const guild = cache.updateGuild(packet.d);
        return () => this.#emit("guildUpdate", guild, old);
      }
      case "GUILD_DELETE": {
        const { id, unavailable } = packet.d;
        // An outage: the bot is still in the server.
        if (unavailable) return () => this.#arrived(id);
        this.#guildIds.delete(id);
        const guild = cache.removeGuild(id);
        return () => {
          this.#emit("guildRemove", { id, guild });
          this.#arrived(id);
        };
      }

      case "GUILD_MEMBER_ADD": {
        const { guild_id: guildId, ...raw } = packet.d;
        cache.countMembers(guildId, 1);
        return () => this.#emit("memberAdd", new Member(this, guildId, raw));
      }
      case "GUILD_MEMBER_UPDATE": {
        const { guild_id: guildId, ...raw } = packet.d;
        return () => this.#emit("memberUpdate", new Member(this, guildId, raw as RawMember));
      }
      case "GUILD_MEMBER_REMOVE": {
        const { guild_id: guildId, user } = packet.d;
        cache.countMembers(guildId, -1);
        return () => this.#emit("memberRemove", { guildId, user: new User(user) });
      }
      case "GUILD_BAN_ADD":
      case "GUILD_BAN_REMOVE": {
        const { guild_id: guildId, user } = packet.d;
        const event = packet.t === "GUILD_BAN_ADD" ? "banAdd" : "banRemove";
        return () => this.#emit(event, { guildId, user: new User(user) });
      }

      case "CHANNEL_CREATE": {
        const channel = cache.setChannel(packet.d);
        return () => this.#emit("channelCreate", channel);
      }
      case "CHANNEL_UPDATE": {
        const old = cache.channels.get(packet.d.id);
        const channel = cache.setChannel(packet.d);
        return () => this.#emit("channelUpdate", channel, old);
      }
      case "CHANNEL_DELETE":
        cache.removeChannel(packet.d.id, packet.d.guild_id);
        return () => this.#emit("channelDelete", new Channel(this, packet.d));
      case "THREAD_CREATE":
      case "THREAD_UPDATE": {
        const old = cache.channels.get(packet.d.id);
        if (packet.d.thread_metadata?.archived) cache.removeChannel(packet.d.id, packet.d.guild_id);
        else cache.setChannel(packet.d);
        const thread = cache.channels.get(packet.d.id) ?? new Channel(this, packet.d);
        if (packet.t === "THREAD_UPDATE") return () => this.#emit("threadUpdate", thread, old);
        // Discord also sends this when the bot is added to a thread that already exists.
        return packet.d.newly_created ? () => this.#emit("threadCreate", thread) : undefined;
      }
      case "THREAD_DELETE": {
        const { id, guild_id: guildId, parent_id: parentId } = packet.d;
        const thread = cache.channels.get(id);
        cache.removeChannel(id, guildId);
        return () => this.#emit("threadDelete", { id, guildId, parentId, thread });
      }
      case "THREAD_LIST_SYNC":
        cache.syncThreads(packet.d.guild_id, packet.d.channel_ids, packet.d.threads);
        return undefined;

      case "GUILD_ROLE_CREATE": {
        const role = cache.setRole(packet.d.guild_id, packet.d.role);
        return () => this.#emit("roleCreate", role);
      }
      case "GUILD_ROLE_UPDATE": {
        const { guild_id: guildId, role: raw } = packet.d;
        const old = cache.guilds.get(guildId)?.roles.get(raw.id);
        const role = cache.setRole(guildId, raw);
        return () => this.#emit("roleUpdate", role, old);
      }
      case "GUILD_ROLE_DELETE": {
        const { guild_id: guildId, role_id: id } = packet.d;
        const role = cache.removeRole(guildId, id);
        return () => this.#emit("roleDelete", { id, guildId, role });
      }

      case "MESSAGE_CREATE":
        return () => this.#emit("messageCreate", new Message(this, packet.d));
      case "MESSAGE_UPDATE":
        return () => this.#emit("messageUpdate", new Message(this, packet.d));
      case "MESSAGE_DELETE":
      case "MESSAGE_DELETE_BULK": {
        const { channel_id: channelId, guild_id: guildId = null } = packet.d;
        const ids = "ids" in packet.d ? packet.d.ids : [packet.d.id];
        return () => {
          for (const id of ids) this.#emit("messageDelete", { id, channelId, guildId });
        };
      }
      case "MESSAGE_REACTION_ADD":
      case "MESSAGE_REACTION_REMOVE": {
        const { user_id: userId, channel_id: channelId, message_id: messageId, guild_id: guildId = null, emoji } = packet.d;
        const reaction = { userId, channelId, messageId, guildId, emoji: emojiName(emoji) };
        if (packet.t === "MESSAGE_REACTION_REMOVE") return () => this.#emit("reactionRemove", reaction);
        const member = packet.d.member && guildId ? new Member(this, guildId, packet.d.member) : null;
        return () => this.#emit("reactionAdd", { ...reaction, member });
      }
      case "MESSAGE_REACTION_REMOVE_ALL":
      case "MESSAGE_REACTION_REMOVE_EMOJI": {
        const { channel_id: channelId, message_id: messageId, guild_id: guildId = null } = packet.d;
        const emoji = "emoji" in packet.d ? emojiName(packet.d.emoji) : null;
        return () => this.#emit("reactionsClear", { channelId, messageId, guildId, emoji });
      }
      case "TYPING_START": {
        const { user_id: userId, channel_id: channelId, guild_id: guildId = null, member: raw } = packet.d;
        const member = raw && guildId ? new Member(this, guildId, raw) : null;
        return () => this.#emit("typingStart", { userId, channelId, guildId, member });
      }
      case "CHANNEL_PINS_UPDATE": {
        const { channel_id: channelId, guild_id: guildId = null, last_pin_timestamp: last } = packet.d;
        return () => this.#emit("pinsUpdate", { channelId, guildId, lastPinnedAt: last ? new Date(last) : null });
      }

      case "MESSAGE_POLL_VOTE_ADD":
      case "MESSAGE_POLL_VOTE_REMOVE": {
        const { user_id: userId, channel_id: channelId, message_id: messageId, guild_id: guildId = null, answer_id: answerId } = packet.d;
        const event = packet.t === "MESSAGE_POLL_VOTE_ADD" ? "pollVoteAdd" : "pollVoteRemove";
        return () => this.#emit(event, { userId, channelId, messageId, guildId, answerId });
      }

      case "VOICE_STATE_UPDATE": {
        const { guild_id: guildId, user_id: userId, member: raw } = packet.d;
        if (!guildId) return undefined;
        const states = cache.setVoiceState(guildId, packet.d);
        const member = raw ? new Member(this, guildId, raw) : null;
        return () => {
          if (this.isMe(userId) && states.after) this.waiters.offer(`voice:${guildId}`, states.after.channelId);
          this.#emit("voiceChange", { guildId, userId, member, ...states });
        };
      }
      case "VOICE_SERVER_UPDATE":
        // Unlike voice states, this comes without an intent.
        return () => this.waiters.offer(`voice:${packet.d.guild_id}`, ANY_CHANNEL);
      case "VOICE_CHANNEL_STATUS_UPDATE": {
        const { id: channelId, guild_id: guildId, status } = packet.d;
        return () => this.#emit("voiceStatusUpdate", { channelId, guildId, status: status || null });
      }
      case "STAGE_INSTANCE_CREATE":
        return () => this.#emit("stageStart", new Stage(this, packet.d));
      case "STAGE_INSTANCE_UPDATE":
        return () => this.#emit("stageUpdate", new Stage(this, packet.d));
      case "STAGE_INSTANCE_DELETE":
        return () => this.#emit("stageEnd", new Stage(this, packet.d));
      case "ENTITLEMENT_CREATE":
        return () => this.#emit("purchaseCreate", new Purchase(this, packet.d));
      case "ENTITLEMENT_UPDATE":
        return () => this.#emit("purchaseUpdate", new Purchase(this, packet.d));
      case "ENTITLEMENT_DELETE":
        return () => this.#emit("purchaseDelete", new Purchase(this, packet.d));
      case "SUBSCRIPTION_CREATE":
        return () => this.#emit("subscriptionCreate", new Subscription(packet.d));
      case "SUBSCRIPTION_UPDATE":
        return () => this.#emit("subscriptionUpdate", new Subscription(packet.d));
      case "SUBSCRIPTION_DELETE":
        return () => this.#emit("subscriptionDelete", new Subscription(packet.d));
      case "INVITE_CREATE":
        return () => this.#emit("inviteCreate", new Invite(this, packet.d));
      case "INVITE_DELETE": {
        const { code, channel_id: channelId, guild_id: guildId = null } = packet.d;
        return () => this.#emit("inviteDelete", { code, channelId, guildId });
      }
      case "GUILD_EMOJIS_UPDATE": {
        const { guild_id: guildId } = packet.d;
        const emojis = packet.d.emojis.map((raw) => new Emoji(this, guildId, raw));
        const old = cache.setEmojis(guildId, packet.d.emojis);
        return () => this.#emit("emojisUpdate", { guildId, emojis, old });
      }
      case "GUILD_STICKERS_UPDATE": {
        const { guild_id: guildId } = packet.d;
        const stickers = packet.d.stickers.map((raw) => new Sticker(this, guildId, raw));
        const old = cache.setStickers(guildId, packet.d.stickers);
        return () => this.#emit("stickersUpdate", { guildId, stickers, old });
      }
      case "GUILD_SOUNDBOARD_SOUND_CREATE":
        return () => this.#emit("soundCreate", new Sound(this, packet.d));
      case "GUILD_SOUNDBOARD_SOUND_UPDATE":
        return () => this.#emit("soundUpdate", new Sound(this, packet.d));
      case "GUILD_SOUNDBOARD_SOUNDS_UPDATE": {
        const { guild_id, soundboard_sounds: sounds } = packet.d;
        return () => {
          for (const raw of sounds) this.#emit("soundUpdate", new Sound(this, { ...raw, guild_id }));
        };
      }
      case "GUILD_SOUNDBOARD_SOUND_DELETE": {
        const { sound_id: id, guild_id: guildId } = packet.d;
        return () => this.#emit("soundDelete", { id, guildId });
      }
      case "GUILD_SCHEDULED_EVENT_CREATE":
        return () => this.#emit("scheduledEventCreate", new ScheduledEvent(this, packet.d));
      case "GUILD_SCHEDULED_EVENT_UPDATE":
        return () => this.#emit("scheduledEventUpdate", new ScheduledEvent(this, packet.d));
      case "GUILD_SCHEDULED_EVENT_DELETE":
        return () => this.#emit("scheduledEventDelete", new ScheduledEvent(this, packet.d));
      case "GUILD_AUDIT_LOG_ENTRY_CREATE": {
        const { guild_id: guildId, ...raw } = packet.d;
        return () => this.#emit("auditLogEntry", new AuditLogEntry(guildId, raw));
      }
      case "AUTO_MODERATION_ACTION_EXECUTION":
        return () => this.#emit("autoModAction", readAutoModAction(packet.d));

      case "INTERACTION_CREATE":
        return () => void this.#interaction(packet.d);
      default:
        return undefined;
    }
  }

  /** Waits for the servers that Discord sends right after the login, then reports that the bot is ready. */
  #load(guildIds: ReadonlySet<string>): void {
    clearTimeout(this.#loading?.timer);
    const ids = new Set([...(this.#loading?.ids ?? []), ...(this.#loadsGuilds ? guildIds : [])]);
    const giveUp = () => {
      ids.clear();
      this.#checkLoaded();
    };
    this.#loading = { ...this.#loading, ids, timer: setTimeout(giveUp, GUILD_TIMEOUT) };
    this.#checkLoaded();
  }

  #arrived(guildId: string): void {
    if (!this.#loading) return;
    this.#loading.ids.delete(guildId);
    if (this.#loading.ids.size) this.#loading.timer.refresh();
    this.#checkLoaded();
  }

  /** The bot is ready once every connection has logged in and all of their servers have arrived. */
  #checkLoaded(): void {
    if (!this.#starting && !this.#loading?.ids.size) this.#loaded();
  }

  /** Ends the wait. With an error, `connect()` fails and "ready" is not emitted. */
  #loaded(error?: Error): void {
    const loading = this.#loading;
    if (!loading) return;
    this.#loading = undefined;
    clearTimeout(loading.timer);
    if (error) {
      loading.reject?.(error);
      return;
    }
    this.#emit("ready");
    loading.resolve?.();
  }
}

function toError(error: unknown): Error {
  return error instanceof Error ? error : new AypaError(String(error), { cause: error });
}

async function fetchOwners(rest: Rest): Promise<ReadonlySet<string>> {
  const { owner, team } = await rest.get<RawApplicationOwner>("/applications/@me");
  // The owner of a bot that belongs to a team is an account that nobody uses.
  if (!team) return new Set(owner && [owner.id]);
  const members = team.members.filter(({ role, membership_state: state }) => role !== "read_only" && state === JOINED);
  return new Set([team.owner_user_id, ...members.map(({ user }) => user.id)]);
}

function register<T>(handlers: Map<string, InteractionHandler<T>>, id: string, handler: InteractionHandler<T>): void {
  if (handlers.has(id)) throw new AypaError(`"${id}" already has a handler`);
  handlers.set(id, handler);
}

/** Calls the handler for an exact ID, or else the one with the longest matching "*" pattern. */
function route<T extends { customId: string }>(handlers: Map<string, InteractionHandler<T>>, interaction: T): unknown {
  const id = interaction.customId;
  const exact = handlers.get(id);
  if (exact) return exact(interaction, "");
  for (let end = id.length; end >= 0; end--) {
    const handler = handlers.get(`${id.slice(0, end)}*`);
    if (handler) return handler(interaction, id.slice(end));
  }
  return undefined;
}
