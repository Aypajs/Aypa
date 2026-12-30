import { EventEmitter } from "node:events";
import type { Server } from "node:http";
import { Cache, type CacheOptions } from "./cache.js";
import { ANY_CHANNEL, applyPacket, type DispatchContext } from "./client/dispatch.js";
import { type ClientEvents, type Emit, NEEDED_INTENTS, type WaitableEvent } from "./client/events.js";
import { type ClickHandler, type CollectHandler, type CollectingOptions, type CollectOptions, type ErrorReply, Handlers, type InteractionHandler, type Prefix } from "./client/handlers.js";
import { Startup } from "./client/startup.js";
import { findCommandId, type RawCommand, sameCommands } from "./commands/compare.js";
import { loadFolder, reloadFiles, type ReloadResult } from "./commands/loader.js";
import type { CommandOption } from "./commands/options.js";
import type { CommandCheck, CommandGroup, CommandInfo, MessageCommand, SlashCommand, UserCommand } from "./commands/registry.js";
import { emojiSegment } from "./components/emoji.js";
import { doctorMode } from "./doctor/mode.js";
import { AypaError, DiscordAPIError, toError } from "./errors.js";
import { type IntentName, Intents, resolveIntents } from "./gateway/intents.js";
import { MemberRequests, REQUEST_MEMBERS } from "./gateway/members.js";
import { checkPayload } from "./gateway/payload.js";
import { type Connection, type GuildShard, type Shard, type ShardOptions, Shards } from "./gateway/shards.js";
import { presenceBody, type StatusOptions } from "./gateway/status.js";
import type { ComponentInteraction } from "./interactions/component.js";
import type { FormInteraction } from "./interactions/form.js";
import { serve, type SignatureCheck, signatureCheck } from "./interactions/web.js";
import type { Texts } from "./languages.js";
import type { Plugin } from "./plugin.js";
import { isLinked, linkProcess, type ProcessLink } from "./processes/link.js";
import { Processes } from "./processes/processes.js";
import { type RequestOptions, Rest, type RestOptions } from "./rest/rest.js";
import { segment } from "./rest/route.js";
import { type App, appBody, type EditAppOptions, inviteLink, type InviteLinkOptions, readActivity, readApp, type RunningActivity } from "./structures/app.js";
import { Channel } from "./structures/channel.js";
import { AppEmoji, emojiCreateBody, type EmojiOptions } from "./structures/emoji.js";
import { type GuildPreview, readPreview, readRegion, readWidget, type VoiceRegion, type Widget } from "./structures/guild-preview.js";
import { Guild } from "./structures/guild.js";
import { imageData } from "./structures/image.js";
import { Invite, inviteCode } from "./structures/invite.js";
import { linkedRoleBody, type LinkedRoleField, linkedRoleFieldBody, type LinkedRoleOptions, readLinkedRoleField } from "./structures/linked-role.js";
import type { Member } from "./structures/member.js";
import {
  type AllowedMentions,
  type FetchMessagesOptions,
  type ChannelMessageOptions,
  channelMessageBody,
  filesOf,
  Message,
  messageBody,
  type MessageOptions,
} from "./structures/message.js";
import {
  type FetchPurchasesOptions,
  Product,
  Purchase,
  Subscription,
  SUBSCRIPTION_GROUP,
  type TestPurchaseOptions,
} from "./structures/shop.js";
import { Sound } from "./structures/sound.js";
import { Template } from "./structures/template.js";
import { User } from "./structures/user.js";
import type {
  GatewayPacket,
  RawApp,
  RawChannel,
  RawCommandPermissions,
  RawEmoji,
  RawEntitlement,
  RawGuild,
  RawGuildPreview,
  RawGuildTemplate,
  RawGuildWidget,
  RawInteraction,
  RawInvite,
  RawStickerPack,
  RawMessage,
  RawRunningActivity,
  RawSku,
  RawSound,
  RawSubscription,
  RawUser,
  RawVoiceRegion,
  RawWebhook,
} from "./types/index.js";
import { type AppEvent, readAppEvent, type RawAppEvent } from "./interactions/app-events.js";
import { Webhook } from "./structures/webhook.js";
import { readStickerPack, type StickerPack } from "./structures/sticker.js";
import { Scheduler, type StoredTask, type TaskInfo, type TaskOptions } from "./tasks/scheduler.js";
import { type CommandPermissionsChange, readCommandPermissions } from "./structures/integration.js";
import { type Simulation, testMode } from "./test-mode.js";
import { Waiters, type WaitOptions } from "./waiters.js";

/** The most messages Discord returns at once. */
const MESSAGE_PAGE = 100;
/** The most members Discord looks up at once. */
const MEMBER_BATCH = 100;
/** The type of the command that opens an Activity. */
const ENTRY_POINT = 4;
/** Seconds until giving up on joining a voice channel. Discord does not say when it refuses. */
const VOICE_TIMEOUT = 10;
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
  /**
   * The bot's texts from `languages()`. Aypa then uses those that start with `aypa.` instead of its own
   * English ones, for example for cooldowns.
   */
  texts?: Texts<any>;
  /**
   * Remember servers, channels and roles, which needs the `guilds` intent. For members, messages or who
   * is online too, say which: `{ members: true, messages: 100 }`. Default: true.
   */
  cache?: boolean | CacheOptions;
  /** How many connections to use. Only bots in many servers need more than one. Default: "auto". */
  shards?: ShardOptions;
  /**
   * Receive events compressed. Needs much less traffic, but more processor time and memory. Default: false.
   */
  compress?: boolean;
  /**
   * What typed commands start with, such as `"!"`. For commands with `typed: true`. Needs the
   * `messageContent` intent. Without a prefix, people mention the bot: `@YourBot roll 6`, which needs no
   * such intent. Can be a function, for example for a different one in each server.
   */
  prefix?: Prefix;
  /**
   * Run one after another before every command, also typed ones, for example to leave out people that the bot ignores. A
   * command only runs if all of them return true, and its own `checks` after them. Buttons and forms do not have them.
   */
  checks?: readonly CommandCheck[];
  /** How requests to Discord are made. */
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

/** A Discord bot. */
export class Client extends EventEmitter<ClientEvents> {
  /** Direct access to every Discord API endpoint. */
  readonly rest: Rest;
  /** The processes this bot runs in, to ask them something. See `startProcesses()`. */
  readonly processes: Processes;
  /** Only set if `startProcesses()` started this process. */
  readonly #link: ProcessLink | undefined;
  readonly #shards: Shards;
  /** @internal */
  declare readonly allowedMentions: AllowedMentions | undefined;
  /** @internal */
  declare readonly texts: Texts | undefined;
  /** @internal */
  declare readonly waiters: Waiters;
  /** @internal */
  declare readonly cache: Cache;
  readonly #intents: number;
  readonly #startup: Startup;
  readonly #handlers: Handlers;
  readonly #tasks: Scheduler;
  readonly #hasPrefix: boolean;
  readonly #hasCache: boolean;
  readonly #members: MemberRequests;
  readonly #context: DispatchContext;
  /** Stands in for Discord. Only set in tests. */
  readonly #simulation: Simulation | undefined;
  /** Checks web requests. Only set with a public key. */
  readonly #signed: SignatureCheck | undefined;
  #server: Server | undefined;
  #user: User | undefined;
  #owners: Promise<ReadonlySet<string>> | undefined;
  readonly #plugins = new Map<string, Plugin<unknown>>();
  /** Where `syncCommands()` was used, by server ID, or undefined for everywhere. */
  readonly #synced = new Set<string | undefined>();
  /** The commands on Discord by server ID, or undefined for those in every server. */
  readonly #published = new Map<string | undefined, RawCommand[]>();

  constructor(token: string | undefined, options: ClientOptions) {
    // Sends rejections from async event handlers to the "error" event.
    super({ captureRejections: true });
    const clean = typeof token === "string" ? token.trim().replace(/^Bot\s+/i, "") : "";
    if (!clean && !testMode.simulate) throw new AypaError("A bot token is required. Is your environment variable set?");
    if (options && "publicKey" in options && !options.publicKey) throw new AypaError("The public key is missing");
    const intents = options?.publicKey && options.intents === undefined ? 0 : resolveIntents(options?.intents);
    this.#signed = options.publicKey === undefined ? undefined : signatureCheck(options.publicKey);
    // Not enumerable, so logging a client stays readable.
    Object.defineProperty(this, "allowedMentions", { value: options.allowedMentions });
    Object.defineProperty(this, "texts", { value: options.texts });
    Object.defineProperty(this, "waiters", { value: new Waiters() });
    this.#intents = intents;
    const cache = new Cache(this, options.cache ?? true);
    Object.defineProperty(this, "cache", { value: cache });
    this.rest = new Rest(clean, options.rest);
    this.#link = testMode.simulate ? undefined : linkProcess(this);
    if (this.#link) this.rest.share(this.#link);
    this.processes = new Processes(this.#link);
    const dispatch = (packet: GatewayPacket, shard: Shard) => {
      // The cache is brought up to date first, so that every listener sees the new state.
      const emit = applyPacket(packet, shard, this.#context);
      this.#emit("raw", packet);
      const waits = emit?.();
      // Tests have to wait for it too.
      if (waits instanceof Promise) void this.#simulation?.track("The store", () => waits);
    };
    this.#shards = new Shards(clean, intents, options.shards ?? "auto", options.compress ?? false, this.rest, this.#link, {
      dispatch,
      disconnect: (info) => {
        if (!info.reconnecting) this.#startup.cancel(new AypaError(`Disconnected before the bot was ready: ${info.reason}`));
        this.#emit("disconnect", info);
        if (!info.reconnecting) this.#cancelWaiting();
      },
      error: (error) => {
        if (this.#link) void this.#link.failed(error).then(() => this.emit("error", error));
        else this.emit("error", error);
      },
    });
    const emit: Emit = (event, ...args) => this.#emit(event, ...args);
    this.#startup = new Startup(options.cache !== false && this.hasIntent("guilds"), () => {
      this.#startTasks();
      emit("ready");
      this.#link?.ready();
    });
    this.#handlers = new Handlers(this, emit, (error) => this.#report(error), (work) => (this.#simulation ? this.#simulation.track("Something that collects", work) : work()), options);
    this.#hasPrefix = options.prefix !== undefined;
    this.#hasCache = options.cache !== false;
    this.#tasks = new Scheduler(this, (_, run) => void run().catch((error: unknown) => this.#report(error)));
    this.#members = new MemberRequests(async (guildId, body) => {
      if (!this.#simulation) return this.#shards.request(guildId, REQUEST_MEMBERS, body);
      this.#simulation.sendMembers(guildId, body);
      return true;
    });
    this.#context = {
      client: this,
      cache,
      startup: this.#startup,
      handlers: this.#handlers,
      members: this.#members,
      emit,
      typed: (message) => {
        const run = () => this.#handlers.handleMessage(message);
        void (this.#simulation ? this.#simulation.track("The typed command", run) : run());
      },
      getUser: () => this.#user,
      setUser: (user) => (this.#user = user),
    };
    this.#simulation = testMode.simulate?.(this, {
      receive: (packet) => dispatch(packet, { id: 0, total: 1 }),
      interact: (raw) => {
        this.#emit("raw", { op: 0, t: "INTERACTION_CREATE", s: 0, d: raw });
        return this.#handlers.handle(raw);
      },
    });
    if (this.#simulation) this.rest.simulate(this.#simulation);
  }

  /** The bot's own user. Available once `connect()` has finished. */
  get user(): User {
    if (!this.#user) throw new AypaError("client.user is not available until the client is ready");
    return this.#user;
  }

  /** The servers the bot is in, by ID. Filled once `connect()` has finished. Empty without the `guilds` intent. */
  get guilds(): ReadonlyMap<string, Guild> {
    return this.cache.guilds;
  }

  /** The channels and active threads of all servers, by ID. Filled like `guilds`. */
  get channels(): ReadonlyMap<string, Channel> {
    return this.cache.channels;
  }

  /**
   * How long Discord takes to answer over the connection, in milliseconds. Bots with several
   * connections get the average. Undefined while the bot is not connected.
   */
  get latency(): number | undefined {
    const known = this.connections.map(({ latency }) => latency).filter((latency) => latency !== undefined);
    return known.length ? Math.round(known.reduce((sum, latency) => sum + latency, 0) / known.length) : undefined;
  }

  /** The state of each of the bot's connections in this process. */
  get connections(): Connection[] {
    if (this.#simulation) return [{ id: 0, state: "ready", latency: 0, guildCount: this.guilds.size }];
    const guilds = this.#startup.countByShard(this.#shards.total);
    return this.#shards.list().map((connection) => ({ ...connection, guildCount: guilds.get(connection.id) ?? 0 }));
  }

  /** Connects to Discord. Resolves when the bot is ready, rejects if it cannot log in. */
  async connect(): Promise<void> {
    if (this.#shards.running) throw new AypaError("The client is already connected or connecting");
    if (!this.#link && !this.#simulation && isLinked()) throw new AypaError("startProcesses() runs one bot, but this file connects a second client");
    this.#checkTyped();
    if (doctorMode.examine) return doctorMode.examine(this, "connect");
    try {
      await this.#startup.run(async () => (this.#simulation ? this.#simulation.connect() : this.#shards.connect()));
    } catch (error) {
      await this.#link?.failed(error);
      throw error;
    }
  }

  /**
   * Starts a web server for Discord to send commands, clicks and forms to, instead of `connect()`. Set
   * its public address as "Interactions Endpoint URL" in the developer portal. Needs the `publicKey`
   * option. Stop it with `close()`.
   */
  async listen(port: number): Promise<Server> {
    this.#needKey("listen()");
    if (this.#server) throw new AypaError("The client is already listening");
    if (doctorMode.examine) return doctorMode.examine(this, "listen");
    // Tests need no real port.
    const server = this.#simulation ? new (await import("node:http")).Server() : await serve(port, (request) => this.handleRequest(request));
    this.#server = server;
    this.#startTasks();
    return server;
  }

  /**
   * Handles one web request from Discord, an interaction or an event about the app, for when you already have a web server or use a host without
   * one. Needs the `publicKey` option, and the request's body exactly as it arrived. Hosts that stop
   * your code after the answer have a `waitUntil` function. Pass it on to let handlers finish.
   */
  async handleRequest(request: Request, options: { waitUntil?: (work: Promise<unknown>) => void } = {}): Promise<Response> {
    const signed = this.#needKey("handleRequest()");
    if (request.method !== "POST") return new Response(null, { status: 405 });
    const body = await request.text();
    // Discord tests this from time to time with wrong signatures.
    if (!signed(request.headers, body)) return new Response(null, { status: 401 });
    const raw = JSON.parse(body) as RawInteraction | { type: 1 } | RawAppEvent;
    // First, because events have the same type as the test for interactions.
    if ("event" in raw || raw.type === 0) {
      const event = readAppEvent(this, raw as RawAppEvent);
      // Discord sends an event again if the answer takes too long, so nobody waits for the handlers here.
      if (event) {
        const work = this.#emitAndWait(event);
        options.waitUntil?.(work);
      }
      return new Response(null, { status: 204, headers: { "content-type": "application/json" } });
    }
    if (raw.type === 1) return Response.json({ type: 1 });
    // Handlers answer the same way as with a connection. Discord then expects an empty 202 here.
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, WEB_TIMEOUT);
      const work = this.#handlers.handle(raw as RawInteraction, () => {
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
    this.#tasks.stop();
    this.#server?.close();
    this.#server = undefined;
    this.#shards.close();
    this.#startup.cancel(new AypaError("The client was closed before it was ready"));
    this.#cancelWaiting();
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
    this.#needIntentFor(event);
    return this.waiters.wait<ClientEvents[K]>(`event:${event}`, options);
  }

  #needIntentFor(event: WaitableEvent): void {
    const needed = NEEDED_INTENTS[event];
    if (needed && !needed.some((name) => this.hasIntent(name))) {
      throw new AypaError(`Discord only sends ${event} with the ${needed.join(" or ")} intent`);
    }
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

  /**
   * Loads the files from `load()` again that have changed since, without a restart. If one has a mistake,
   * this rejects and the bot goes on with what it had. If a command looks different now, it is synced
   * again where `syncCommands()` did that before, and `syncError` says if that failed. Start the bot with `node --import aypa/reload`.
   */
  reload(): Promise<ReloadResult> {
    return reloadFiles();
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
    this.#handlers.commands.add(command);
    return this;
  }

  /**
   * Describes commands that start with the same word: `{ name: "tag", description: "Saved texts" }` for `/tag add` and
   * `/tag remove`. Without it, Discord shows `/tag` there.
   */
  commandGroup(group: CommandGroup): this {
    this.#handlers.commands.addGroup(group);
    return this;
  }

  /** The registered commands, for example for a help command. */
  get commands(): readonly CommandInfo[] {
    return this.#handlers.commands.list();
  }

  /**
   * Does something at certain times: `every: "day", at: "09:00"`. Starts once the bot is ready or listening.
   * In a bot with several processes, tasks only run in the first one.
   */
  task(task: TaskOptions): this {
    this.#tasks.add(task as StoredTask);
    return this;
  }

  /** The bot's tasks, and when they run next. */
  get tasks(): TaskInfo[] {
    return this.#tasks.list();
  }

  /** Runs a task now, in this process. Its other times stay the same. Fails if the task does. */
  runTask(name: string): Promise<void> {
    return this.#tasks.run(name);
  }

  /** Takes over tasks that were changed by a reload. @internal */
  refreshTasks(): void {
    this.#tasks.refresh();
  }

  /** Commands, components, forms and tasks by name, for reloading. @internal */
  get registrations(): readonly Map<string, unknown>[] {
    return [...this.#handlers.registrations, this.#tasks.registered];
  }

  /** Syncs the commands everywhere they were synced before. @internal */
  async syncAgain(): Promise<void> {
    if (!this.commands.length) return;
    for (const guildId of this.#synced) await this.syncCommands({ guildId });
  }

  /** The registered commands as Discord gets them, for every server or for one. @internal */
  commandBodies(global = true): ReturnType<Handlers["commands"]["body"]> {
    return this.#handlers.commands.body(global);
  }

  /** What the commands need the bot to be allowed to do. @internal */
  neededPermissions(): ReturnType<Handlers["commands"]["neededPermissions"]> {
    return this.#handlers.commands.neededPermissions();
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
    this.#handlers.component(id, handler);
    return this;
  }

  /** Handles submitted forms with this ID. Supports "*" like `component()`. */
  form(id: string, handler: InteractionHandler<FormInteraction>): this {
    this.#handlers.form(id, handler);
    return this;
  }

  /**
   * Makes the commands on Discord the same as the registered ones, for one server or, without `guildId`,
   * for all of them. Only sends something if there is a difference, so you can call it on every start.
   * Resolves with whether there was one. Commands that are not registered are removed. Works without
   * connecting. Commands with `userInstall` only work outside the server without a `guildId`.
   */
  async syncCommands({ guildId }: { guildId?: string | undefined } = {}): Promise<boolean> {
    const body = this.#handlers.commands.body(guildId === undefined);
    if (!body.length) throw new AypaError("There are no commands to sync. Register them with client.command() first");
    this.#synced.add(guildId);
    if (doctorMode.examine) return false;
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
   * Removes the bot's commands from Discord, for one server or, without `guildId`, those that are everywhere.
   * Resolves with whether there were any. The code of the bot keeps them, so `syncCommands()` brings them
   * back. Works without connecting.
   */
  async clearCommands(options: { guildId?: string } = {}): Promise<boolean> {
    const { guildId } = options;
    // Such as an environment variable that is not set. It would remove far more than it was meant to.
    if ("guildId" in options && !guildId) throw new AypaError('"guildId" is empty. Leave it out to remove the commands that are everywhere');
    this.#synced.delete(guildId);
    if (doctorMode.examine) return false;
    const { path, commands } = await this.#fetchCommands(guildId);
    const entryPoints = commands.filter(({ type }) => type === ENTRY_POINT);
    if (commands.length === entryPoints.length) return false;
    this.#published.set(guildId, await this.rest.put<RawCommand[]>(path, { body: entryPoints }));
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

  /**
   * What the admins of a server changed about who may use the bot's commands. Commands that they left alone are not in it.
   */
  async fetchCommandPermissions(guildId: string): Promise<CommandPermissionsChange[]> {
    const changes = await this.rest.get<RawCommandPermissions[]>(`${await this.#application()}/guilds/${segment(guildId)}/commands/permissions`);
    return changes.map(readCommandPermissions);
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

  /**
   * A link that people can use to add the bot to their server, with the permissions that your commands name in
   * `botPermissions`. Name the permissions yourself if the bot needs more.
   */
  async fetchInviteLink({ permissions = this.neededPermissions(), guildId }: InviteLinkOptions = {}): Promise<string> {
    // Not always the same as the ID of the bot.
    const { id } = await this.rest.get<RawApp>("/applications/@me");
    return inviteLink(id, permissions, guildId);
  }

  /** Asks Discord for your app: its settings, and how many servers and people have it. */
  async fetchApp(): Promise<App> {
    return readApp(await this.rest.get<RawApp>("/applications/@me"));
  }

  /** Changes the settings of your app. Only what you name changes. */
  async editApp(options: EditAppOptions): Promise<App> {
    return readApp(await this.rest.patch<RawApp>("/applications/@me", { body: appBody(options) }));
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

  /** Sends a message to a channel. */
  async sendMessage(channelId: string, message: string | ChannelMessageOptions): Promise<Message> {
    const raw = await this.rest.post<RawMessage>(`/channels/${segment(channelId)}/messages`, {
      body: channelMessageBody(message, this.allowedMentions),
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

  /** Deletes a message. */
  async deleteMessage(channelId: string, messageId: string, reason?: string): Promise<void> {
    await this.rest.delete(`/channels/${segment(channelId)}/messages/${segment(messageId)}`, { reason });
  }

  /** Sends a direct message. Fails if the user does not accept them. */
  async sendDirectMessage(userId: string, message: string | ChannelMessageOptions): Promise<Message> {
    const channel = await this.rest.post<RawChannel>("/users/@me/channels", { body: { recipient_id: userId } });
    return this.sendMessage(channel.id, message);
  }

  /** Loads a message from Discord. */
  async fetchMessage(channelId: string, messageId: string): Promise<Message> {
    return new Message(this, await this.rest.get(`/channels/${segment(channelId)}/messages/${segment(messageId)}`));
  }

  /** Newest first, 50 unless you set `limit`. More than 100 take several requests. */
  async fetchMessages(channelId: string, { limit, before, after, around }: FetchMessagesOptions = {}): Promise<Message[]> {
    const path = `/channels/${segment(channelId)}/messages`;
    const load = async (query: RequestOptions["query"]) => (await this.rest.get<RawMessage[]>(path, { query })).map((raw) => new Message(this, raw));
    if (limit === undefined || limit <= MESSAGE_PAGE) return load({ limit, before, after, around });
    if (around !== undefined || (before !== undefined && after !== undefined)) {
      throw new AypaError(`Discord only takes a limit above ${MESSAGE_PAGE} with either "before" or "after"`);
    }
    const messages: Message[] = [];
    while (messages.length < limit) {
      const size = Math.min(limit - messages.length, MESSAGE_PAGE);
      // After an ID, Discord sends the messages that come right after it, also with the newest first.
      const page = await load(after === undefined ? { limit: size, before } : { limit: size, after });
      if (after === undefined) messages.push(...page);
      else messages.unshift(...page);
      if (page.length < size) break;
      if (after === undefined) before = page.at(-1)!.id;
      else after = page[0]!.id;
    }
    return messages;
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

  /** The stickers that Discord has for everyone. Bots can send them with `stickerIds`. */
  async fetchStickerPacks(): Promise<StickerPack[]> {
    const { sticker_packs: packs } = await this.rest.get<{ sticker_packs: RawStickerPack[] }>("/sticker-packs");
    return packs.map(readStickerPack);
  }

  /** Places where Discord can run voice channels, for the `voiceRegion` option of channels. */
  async fetchVoiceRegions(): Promise<VoiceRegion[]> {
    return (await this.rest.get<RawVoiceRegion[]>("/voice/regions")).map(readRegion);
  }

  /** What everyone can see about a server. The bot has to be in it, unless it is in Discord's server discovery. */
  async fetchGuildPreview(guildId: string): Promise<GuildPreview> {
    return readPreview(await this.rest.get<RawGuildPreview>(`/guilds/${segment(guildId)}/preview`));
  }

  /** What a server shows on websites. Fails with a `DiscordAPIError` if it has turned that off, see `guild.editWidget()`. */
  async fetchWidget(guildId: string): Promise<Widget> {
    return readWidget(await this.rest.get<RawGuildWidget>(`/guilds/${segment(guildId)}/widget.json`));
  }

  /** Loads a user from Discord, also one who shares no server with the bot. */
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

  /** A webhook of a server the bot is in, by ID. Needs the `ManageWebhooks` permission. With its URL, use `new Webhook(url)` instead. */
  async fetchWebhook(webhookId: string): Promise<Webhook> {
    return new Webhook(await this.rest.get<RawWebhook>(`/webhooks/${segment(webhookId)}`), this);
  }

  /**
   * Where one of your app's Activities runs, and who is in it. The ID comes from the Activity itself. Null if it has
   * ended, or if there never was one.
   */
  async fetchActivity(instanceId: string): Promise<RunningActivity | null> {
    try {
      return readActivity(await this.rest.get<RawRunningActivity>(`${await this.#application()}/activity-instances/${segment(instanceId)}`));
    } catch (error) {
      if (error instanceof DiscordAPIError && error.status === 404) return null;
      throw error;
    }
  }

  /** For `collectClicks()` of messages and replies. @internal */
  collectClicks(messageId: string, handler: ClickHandler, options: CollectOptions): Promise<ComponentInteraction[]> {
    return this.#handlers.collect(`click:${messageId}`, handler, options);
  }

  /** For `collectMessages()` and `collectReactions()`. @internal */
  async collectEvent<K extends WaitableEvent>(event: K, handler: CollectHandler<ClientEvents[K][0]>, options: CollectingOptions<ClientEvents[K][0]>): Promise<ClientEvents[K][0][]> {
    this.#needIntentFor(event);
    return this.#handlers.collect(`event:${event}`, handler, options);
  }

  /** Reacts with a unicode emoji ("👍") or a custom one ("name:id"). */
  async addReaction(channelId: string, messageId: string, emoji: string): Promise<void> {
    await this.rest.put(
      `/channels/${segment(channelId)}/messages/${segment(messageId)}/reactions/${emojiSegment(emoji)}/@me`,
    );
  }

  /** See `guild.loadMembers()`. @internal */
  async loadMembers(guildId: string, userIds?: readonly string[]): Promise<Member[]> {
    const { wantsPresences: presences } = this.cache;
    if (!userIds) {
      if (!this.hasIntent("guildMembers")) throw new AypaError("Discord only sends all members with the guildMembers intent");
      return this.#members.load(guildId, { query: "", limit: 0, presences });
    }
    const ids = [...new Set(userIds)];
    const members: Member[] = [];
    for (let i = 0; i < ids.length; i += MEMBER_BATCH) {
      members.push(...(await this.#members.load(guildId, { user_ids: ids.slice(i, i + MEMBER_BATCH), presences })));
    }
    return members;
  }

  /** For `guild.shard`. @internal */
  shardOf(guildId: string): GuildShard {
    const simulation = this.#simulation;
    if (!simulation) return this.#shards.of(guildId);
    return {
      id: 0,
      state: "ready",
      latency: 0,
      send: async (payload) => {
        checkPayload(payload);
        simulation.send(payload);
      },
    };
  }

  /** Asks Discord to change the bot's voice channel in a server. @internal */
  sendVoiceState(guildId: string, channelId: string | null, { muted = false, deaf = false }: VoiceStateOptions): void {
    if (this.#simulation) throw new AypaError("Bots cannot join voice channels in tests");
    void this.#shards.request(guildId, 4, { guild_id: guildId, channel_id: channelId, self_mute: muted, self_deaf: deaf });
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

  /** In tests, tasks only run when the test says so. */
  #startTasks(): void {
    if (!this.#simulation && this.processes.first) this.#tasks.start();
  }

  /** Finds settings with which typed commands would silently do nothing. */
  #checkTyped(): void {
    if (!this.commands.some(({ typed }) => typed)) return;
    if (!this.hasIntent("guilds") || !this.#hasCache) {
      throw new AypaError('Typed commands need the "guilds" intent and the cache, to know who may use them');
    }
    const inGuilds = this.hasIntent("guildMessages");
    if (!inGuilds && !this.hasIntent("directMessages")) throw new AypaError('Typed commands need the "guildMessages" or "directMessages" intent');
    if (this.#hasPrefix && inGuilds && !this.hasIntent("messageContent")) {
      throw new AypaError('The "prefix" needs the "messageContent" intent, because Discord hides what people write from the bot. Without a prefix, people can mention the bot instead');
    }
  }

  #needKey(name: string): SignatureCheck {
    if (!this.#signed) throw new AypaError(`${name} needs the "publicKey" option`);
    return this.#signed;
  }

  /** Emits an event, sending anything a handler throws to "error" so it cannot break the connection. */
  #emit<K extends Exclude<keyof ClientEvents, "error">>(event: K, ...args: ClientEvents[K]): void {
    // Before the listeners, so that one that starts to wait gets the next event and not this one again.
    const source = `event:${event}`;
    this.waiters.offer(source, ...args);
    this.#handlers.collected(source, args[0]);
    try {
      (this.emit as (event: K, ...args: ClientEvents[K]) => boolean).call(this, event, ...args);
    } catch (error) {
      this.#report(error);
    }
  }

  /** Like `#emit()`, but resolves when the listeners are done. */
  async #emitAndWait([event, ...args]: AppEvent): Promise<void> {
    this.waiters.offer(`event:${event}`, ...args);
    // Listeners from `once()` take themselves off the list when they run.
    const listeners = this.rawListeners(event) as ((...args: unknown[]) => unknown)[];
    await Promise.all(
      listeners.map(async (listener) => {
        try {
          await Reflect.apply(listener, this, args);
        } catch (error) {
          this.#report(error);
        }
      }),
    );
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
  #report(error: unknown): void {
    this.emit("error", toError(error));
  }

  #cancelWaiting(): void {
    this.waiters.cancelAll();
    this.#members.cancelAll();
  }
}

async function fetchOwners(rest: Rest): Promise<ReadonlySet<string>> {
  const { owner, team } = await rest.get<RawApplicationOwner>("/applications/@me");
  // The owner of a bot that belongs to a team is an account that nobody uses.
  if (!team) return new Set(owner && [owner.id]);
  const members = team.members.filter(({ role, membership_state: state }) => role !== "read_only" && state === JOINED);
  return new Set([team.owner_user_id, ...members.map(({ user }) => user.id)]);
}
