import { AsyncLocalStorage } from "node:async_hooks";
import { NEEDED_INTENTS, type ClientEvents } from "../client/events.js";
import type { Client } from "../client.js";
import { emojiBody } from "../components/emoji.js";
import { AypaError, toError } from "../errors.js";
import type { GatewayPayload, GatewayRequests } from "../gateway/payload.js";
import { Channel } from "../structures/channel.js";
import { type ChannelType, channelTypeNumber } from "../structures/channel-type.js";
import { Member } from "../structures/member.js";
import { Message } from "../structures/message.js";
import { type PermissionInput, Permissions, resolvePermissions } from "../structures/permissions.js";
import { Role } from "../structures/role.js";
import type { User } from "../structures/user.js";
import { Webhook } from "../structures/webhook.js";
import type { ClientAccess } from "../test-mode.js";
import type { GatewayEvents, GatewayPacket, RawCommandOption, RawInteraction, RawMessage, RawResolved, RawSelect, RawSubmittedField } from "../types/index.js";
import type { Method } from "../rest/rest.js";
import { copy, FakeDiscord, NOTICES, pattern, type TestAnswer, type TestRequest } from "./discord.js";
import { checkCommand, Refusal } from "./rules.js";
import { type SentFile, selectsOf, type StoredMessage, TestMessage, TestReply } from "./messages.js";

// Taken now, so that a test can replace the timers without stopping this.
const { setTimeout: startTimer, clearTimeout: stopTimer, setImmediate: soon } = globalThis;
const DEFAULT_TIMEOUT = 5;
const LAYOUT_TYPES = { 3: "string", 4: "integer", 5: "boolean", 6: "user", 7: "channel", 8: "role", 9: "mentionable", 10: "number", 11: "attachment" } as const;

export interface TestBotOptions {
  /** What the bot may do in the server. Default: everything. */
  botPermissions?: PermissionInput;
  /** Seconds until a test fails because a handler does not finish. Default: 5. */
  timeout?: number;
}

/** Who does something in a test, and where. */
export interface Actor {
  /** Who does it. Default: `bot.tester`, who has no special permissions. */
  by?: Member;
  /** Where. Default: `bot.channel`. */
  channel?: Channel;
  /** Do it in the bot's direct messages. Default: false. */
  direct?: boolean;
  /** The person's language. Default: "en-US". */
  locale?: string;
}

/** A file to upload in a test. */
export type TestFile = SentFile;

/** What someone fills into the option of a command. */
export type TestOptionValue = string | number | boolean | Member | User | Role | Channel | TestFile;

export interface TestCommandOptions extends Actor {
  /** What the person fills in, by option name. */
  options?: Readonly<Record<string, TestOptionValue | undefined>>;
  /** The member, user or message for commands in the right-click menu. */
  target?: Member | User | Message | TestMessage;
}

export interface TestClickOptions extends Omit<Actor, "channel" | "direct"> {
  /** Where the button is. Default: the last message that has it. */
  on?: TestReply | TestMessage;
}

/** What someone fills into the field of a form. */
export type TestFieldValue = string | number | boolean | readonly (string | Member | User | Role | Channel | TestFile)[];

export interface TestMemberOptions {
  /** Their username. */
  name?: string;
  /** Their name in this server. */
  nickname?: string;
  /** For bots that look for someone in particular. Default: a new ID. */
  id?: string;
  /** Roles they have, from `bot.addRole()`. */
  roles?: readonly Role[];
  /** Gives them a role that allows this. */
  permissions?: PermissionInput;
  /** Whether it is a bot. Default: false. */
  bot?: boolean;
}

export interface TestRoleOptions {
  /** The name of the role. */
  name?: string;
  /** The ID of the role. */
  id?: string;
  /** What people with this role may do. */
  permissions?: PermissionInput;
  /** Higher ones are above lower ones. Default: above the roles before it. */
  position?: number;
  /** Such as `0x439cfb`. */
  color?: number;
}

export interface TestChannelOptions {
  /** The name of the channel. */
  name?: string;
  /** The ID of the channel. */
  id?: string;
  /** Default: "text". */
  type?: ChannelType;
  /** The topic of the channel. */
  topic?: string;
  /** Default: false. */
  nsfw?: boolean;
  /** The ID of the category, or of the channel that a thread is in. */
  parentId?: string;
}

/** The error that Discord answers with. */
export interface TestRefusal {
  /** Discord's own error code. Default: 50013, for missing permissions. */
  code?: number;
  /** HTTP status code. Default: 403. */
  status?: number;
  /** Default: "Missing Permissions". */
  message?: string;
}

/** Work that was started by one event or interaction. */
interface Job {
  name: string;
  /** How many answers it is waiting for, such as a click. */
  waiting: number;
}

/** The interactions that the types need no difference for. */
type LooseInteraction = Record<string, unknown> & { type: number; data: object };

/** A bot in a test, in a server with one channel. Made by `testBot()`. */
export class TestBot {
  /** Your client. */
  readonly client: Client;
  readonly #access: ClientAccess;
  readonly #discord: FakeDiscord;
  readonly #payloads: GatewayPayload[] = [];
  readonly #jobs = new Set<Job>();
  readonly #current = new AsyncLocalStorage<Job>();
  readonly #errors: Error[] = [];
  /** Tests that wait until the bot is done. There are several if a test does things at the same time. */
  readonly #waiting = new Set<() => void>();
  #timeout = DEFAULT_TIMEOUT;
  #connected = false;
  #appPermissions = Permissions.Administrator as bigint;
  #sequence = 0;
  readonly #testerId: string;
  readonly #channelId: string;

  /** @internal */
  constructor(client: Client, access: ClientAccess) {
    this.client = client;
    this.#access = access;
    this.#discord = new FakeDiscord(client);
    this.#discord.onProblem = (error) => this.#errors.push(error);
    this.#channelId = this.#discord.guild.system_channel_id!;
    this.#testerId = this.#discord.addMember(this.#discord.addUser("tester")).user.id;
    Object.defineProperty(client, "emit", { value: this.#emit.bind(this) });
    const { waiters } = client;
    const wait = waiters.wait.bind(waiters);
    waiters.wait = (key, options) => {
      const job = this.#current.getStore();
      const result = wait(key, options);
      if (job) {
        job.waiting++;
        this.#wake();
        const done = () => void job.waiting--;
        result.then(done, done);
      }
      return result;
    };
  }

  // What stands around the bot

  /** The ID of the server. */
  get guildId(): string {
    return this.#discord.guild.id;
  }

  /** The channel where everything happens unless you say otherwise. It is also the one for system messages. */
  get channel(): Channel {
    return this.#channelOf(this.#channelId);
  }

  /** Someone without special permissions, who uses the bot unless you say otherwise. */
  get tester(): Member {
    return this.member(this.#testerId);
  }

  /** The owner of the server and of the bot. */
  get owner(): Member {
    return this.member(this.#discord.owner.id);
  }

  /** Someone in the server as they are now, for example after the bot gave them a role. Fails if they are not there. */
  member(id: string): Member {
    const raw = this.#discord.members.get(id);
    if (!raw) throw new AypaError(`${this.#discord.users.get(id)?.username ?? `The user "${id}"`} is not in the server`);
    return new Member(this.client, this.guildId, copy(raw));
  }

  /** Whether someone is in the server, for example after the bot removed them. */
  hasMember(id: string): boolean {
    return this.#discord.members.has(id);
  }

  /** Puts someone in the server, without telling the bot. Use `join()` to test a welcome message. */
  addMember({ name = "member", nickname, id, roles = [], permissions, bot }: TestMemberOptions = {}): Member {
    const roleIds = roles.map((role) => role.id);
    if (permissions !== undefined) roleIds.push(this.addRole({ name: `${name}'s role`, permissions }).id);
    const user = this.#discord.addUser(name, copy({ id, bot }));
    const raw = this.#discord.addMember(user, { nick: nickname ?? null, roles: roleIds });
    this.client.cache.setMember(this.guildId, copy(raw));
    return this.member(user.id);
  }

  /** Makes a role, without telling the bot. */
  addRole({ name = "role", ...options }: TestRoleOptions = {}): Role {
    return this.client.cache.setRole(this.guildId, copy(this.#discord.addRole(defined({ name, ...options }))));
  }

  /** Makes a channel, without telling the bot. */
  addChannel({ name = "channel", id, type = "text", topic, nsfw, parentId }: TestChannelOptions = {}): Channel {
    const number = channelTypeNumber(type);
    const thread = number >= 10 && number <= 12;
    const metadata = { archived: false, auto_archive_duration: 1440, archive_timestamp: new Date().toISOString(), locked: false };
    const raw = this.#discord.addChannel(
      defined({ name, id, type: number, topic, nsfw, parent_id: parentId, thread_metadata: thread ? metadata : undefined }),
    );
    return this.client.cache.setChannel(copy(raw));
  }

  /** Makes a webhook, without telling the bot. For a bot that has the address of one: `new Webhook(bot.addWebhook().url!)`. */
  addWebhook({ name = "webhook", channel = this.channel }: { name?: string; channel?: Channel } = {}): Webhook {
    return new Webhook(copy(this.#discord.addWebhook(channel.id, name)), this.client);
  }

  /** Starts an Activity of the bot's app, and returns its ID for `client.fetchActivity()`. */
  addActivity({ members = [this.tester], channel = this.channel }: { members?: readonly Member[]; channel?: Channel } = {}): string {
    return this.#discord.addActivity(channel.id, members.map(({ id }) => id));
  }

  /** Ends an Activity, because everyone has left it. */
  endActivity(id: string): void {
    this.#discord.activities.delete(id);
  }

  // What people do

  /** Someone joins the server. */
  async join(options: TestMemberOptions = {}): Promise<Member> {
    this.#need("memberAdd");
    const member = this.addMember(options);
    await this.event("GUILD_MEMBER_ADD", { ...copy(this.#discord.members.get(member.id)!), guild_id: this.guildId });
    return this.hasMember(member.id) ? this.member(member.id) : member;
  }

  /** Someone leaves the server. */
  async leave(member: Member): Promise<void> {
    this.#need("memberRemove");
    this.member(member.id);
    this.#discord.members.delete(member.id);
    await this.event("GUILD_MEMBER_REMOVE", { guild_id: this.guildId, user: member.raw.user });
  }

  /**
   * Someone sends a message. Resolves once the bot has dealt with it. What the bot sends is in
   * `bot.messages`.
   */
  async message(content: string, { files = [], ...actor }: Actor & { files?: readonly TestFile[] } = {}): Promise<Message> {
    const { by, channelId, direct } = this.#place(actor);
    const needed = direct ? "directMessages" : "guildMessages";
    if (!this.client.hasIntent(needed)) throw new AypaError(`Discord only sends these messages with the ${needed} intent`);
    const { raw } = this.#discord.addMessage({
      channel_id: channelId,
      author: by.raw.user,
      content,
      attachments: files.map((file) => this.#discord.attachment(file)),
    });
    // Discord leaves the content out without the intent, unless the message is for the bot.
    const readable = direct || this.client.hasIntent("messageContent") || content.includes(`<@${this.#discord.botUser.id}>`);
    const { user: _, ...member } = by.raw;
    const sent = { ...copy(raw), ...(!readable && { content: "", attachments: [] }), ...(!direct && { guild_id: this.guildId, member }) };
    await this.event("MESSAGE_CREATE", sent as GatewayEvents["MESSAGE_CREATE"]);
    return new Message(this.client, sent);
  }

  /** Someone reacts to a message, with a unicode emoji ("👍") or a custom one ("name:id"). */
  async react(message: Message | TestMessage, emoji: string, { by: person = this.tester, isSuper = false }: { by?: Member; isSuper?: boolean } = {}): Promise<void> {
    this.#need("reactionAdd");
    const by = this.member(person.id);
    const { raw } = this.#discord.react(message.channelId, message.id, emoji, by.id, isSuper);
    const guild = this.#discord.channels.get(raw.channel_id)?.guild_id ? { guild_id: this.guildId, member: by.raw } : {};
    const { id = null, name } = emojiBody(emoji)!;
    const target = { channel_id: raw.channel_id, message_id: raw.id, message_author_id: raw.author.id, ...guild };
    await this.event("MESSAGE_REACTION_ADD", { ...target, user_id: by.id, emoji: { id, name: name ?? null }, burst: isSuper });
  }

  /** Someone uses a command. Resolves once the bot has answered or is waiting for something, such as a click. */
  async command(name: string, { options = {}, target, ...actor }: TestCommandOptions = {}): Promise<TestReply> {
    const place = this.#place(actor);
    const type = target === undefined ? 1 : target instanceof Message || target instanceof TestMessage ? 3 : 2;
    const [root, ...rest] = type === 1 ? name.split(" ") : [name];
    const bodies = this.client.commandBodies();
    const body = bodies.find((command) => command.type === type && command.name === root);
    let level: { name: string; type: number; options?: any[] } | undefined = body;
    const path = rest.map((part) => (level = level?.options?.find((option) => option.name === part && option.type <= 2)));
    if (!body || !level || level.options?.some((option) => option.type <= 2)) {
      const known = this.client.commands.map((command) => command.name).join(", ");
      throw new AypaError(`The bot has no command "${name}"${known ? `. It has ${known}` : ". Load your commands before the test"}`);
    }
    try {
      checkCommand(body as Parameters<typeof checkCommand>[0]);
    } catch (error) {
      throw new AypaError(`Discord would not take the command "${name}": ${(error as Error).message}`, { cause: error });
    }
    this.#checkAccess(name, body, place);

    const resolved: RawResolved = {};
    const values = this.#fill(name, level.options ?? [], options, resolved, place.guildId);
    const nested = path.reduceRight<RawCommandOption[]>((inner, part) => [{ name: part!.name, type: part!.type, options: inner }], values);
    let targetId: string | undefined;
    if (target instanceof Message || target instanceof TestMessage) {
      targetId = target.id;
      resolved.messages = { [target.id]: copy(target.raw) };
    } else if (target) targetId = this.#resolve(target, resolved, place.guildId);
    const data = defined({ id: this.#discord.id(), name: root!, type, options: nested, resolved, target_id: targetId });
    return this.#interact({ type: 2, data }, place, `The command "${name}"`);
  }

  /** Someone types in an option with autocomplete. Resolves with what the bot suggests. */
  async autocomplete(
    name: string,
    option: string,
    value: string | number,
    { options = {}, ...actor }: Omit<TestCommandOptions, "target"> = {},
  ): Promise<{ name: string; value: string | number }[]> {
    const place = this.#place(actor);
    const [root, ...rest] = name.split(" ");
    let level: any = this.client.commandBodies().find((command) => command.type === 1 && command.name === root);
    const path = rest.map((part) => (level = level?.options?.find((inner: { name: string }) => inner.name === part)));
    const definition = level?.options?.find((inner: { name: string }) => inner.name === option);
    if (!definition?.autocomplete) throw new AypaError(`The command "${name}" has no option "${option}" with autocomplete`);
    const others = level.options.filter((inner: { name: string }) => inner.name in options && inner.name !== option);
    const values = this.#fill(name, others, options, {}, place.guildId);
    values.push({ name: option, type: definition.type, value, focused: true });
    const nested = path.reduceRight<RawCommandOption[]>((inner, part) => [{ name: part.name, type: part.type, options: inner }], values);
    const token = this.#token();
    await this.#interact({ type: 4, data: { id: this.#discord.id(), name: root!, type: 1, options: nested } }, place, `The autocomplete of "${name}"`, token);
    return copy(this.#discord.replies.get(token)!.choices ?? []);
  }

  /**
   * Someone presses a button, or an action in an overflow menu. Name it by its ID or its text. By default,
   * it is the person the message was for.
   */
  async click(button: string, options: TestClickOptions = {}): Promise<TestReply> {
    const stored = this.#findMessage(options.on, `button "${button}"`, (message) => findButton(message, button) !== undefined);
    const { id, disabled, url } = findButton(new TestMessage(stored), button)!;
    if (disabled) throw new AypaError(`The button "${button}" is disabled`);
    if (id === undefined) throw new AypaError(`The button "${button}" opens ${url ?? "something in Discord"}, so the bot is not told about it`);
    return this.#useComponent(stored, { custom_id: id, component_type: 2 }, options, `The click on "${button}"`);
  }

  /** Someone picks something in a menu. Name the menu by its ID or its placeholder. */
  async select(menu: string, picked: string | Member | User | Role | Channel | readonly (string | Member | User | Role | Channel)[], options: TestClickOptions = {}): Promise<TestReply> {
    const matches = ({ custom_id, placeholder }: RawSelect) => custom_id === menu || placeholder === menu;
    const stored = this.#findMessage(options.on, `menu "${menu}"`, (message) => selectsOf(message.raw).some(matches));
    const raw = selectsOf(stored.raw).find(matches)!;
    if (raw.disabled) throw new AypaError(`The menu "${menu}" is disabled`);
    const list = (Array.isArray(picked) ? picked : [picked]) as readonly (string | Member | User | Role | Channel)[];
    const resolved: RawResolved = {};
    const values = this.#pick(`The menu "${menu}"`, raw, list, resolved, this.#guildOf(stored));
    const data = { custom_id: raw.custom_id, component_type: raw.type, values, resolved };
    return this.#useComponent(stored, data, options, `The choice in "${menu}"`);
  }

  /** Someone fills in the form that `reply` opened, and sends it. The fields are by name. */
  async submit(reply: TestReply, fields: Readonly<Record<string, TestFieldValue>> = {}, actor: Actor = {}): Promise<TestReply> {
    const entry = [...this.#discord.replies.values()].find((stored) => stored.form && stored.form === reply.form);
    if (!entry?.form) throw new AypaError("This reply has no form");
    const { form } = entry;
    const unknown = Object.keys(fields).find((name) => !(name in form.fields));
    if (unknown) throw new AypaError(`The form "${form.id}" has no field "${unknown}". It has ${Object.keys(form.fields).join(", ")}`);
    const place = this.#place({ by: this.#personOf(entry.userId), ...actor });
    const resolved: RawResolved = {};
    const components = Object.entries(form.fields).map(([name, field], i) => {
      const component = { type: field.type, id: i * 2 + 2, custom_id: name, ...this.#field(name, field, fields[name], resolved, place.guildId) };
      return { type: 18, id: i * 2 + 1, component: component as RawSubmittedField };
    });
    const message = entry.message?.raw;
    return this.#interact({ type: 5, data: { custom_id: form.id, components, resolved }, ...(message && { message }) }, place, `The form "${form.id}"`);
  }

  /**
   * Runs one of the bot's tasks now. Tasks never run by themselves in tests. For one-time tasks from
   * `later()`, this runs everything that waits.
   */
  async task(name: string): Promise<void> {
    if (!this.#connected) throw new AypaError("Use testBot() first");
    if (!this.client.tasks.some((task) => task.name === name)) await this.client.runTask(name);
    void this.#track(`The task "${name}"`, () => this.client.runTask(name)).catch((error: unknown) => this.client.emit("error", toError(error)));
    await this.settle();
  }

  /**
   * Sends any other event to the bot, with the data as in Discord's documentation:
   * `bot.event("CHANNEL_PINS_UPDATE", { … })`.
   */
  async event<T extends keyof GatewayEvents>(name: T, data: GatewayEvents[T]): Promise<void> {
    if (!this.#connected) throw new AypaError("Use testBot() first");
    this.#receive(name, data);
    await this.settle();
  }

  // What the bot did

  /**
   * All messages the bot sent, the oldest first. Includes replies and those of webhooks, and leaves out deleted ones and
   * the notices that Discord writes when the bot pins something or starts a thread.
   */
  get messages(): TestMessage[] {
    return [...this.#discord.messages.values()]
      .filter(({ raw, deleted }) => (raw.author.id === this.#discord.botUser.id || this.#discord.webhooks.has(raw.author.id)) && !NOTICES.includes(raw.type) && !deleted)
      .map((message) => new TestMessage(message))
      .filter(({ raw }) => !this.#isThinking(raw));
  }

  /** All requests the bot made, the oldest first. */
  get requests(): readonly TestRequest[] {
    return this.#discord.requests;
  }

  /** The requests to one endpoint. "*" stands for any ID: `bot.requestsTo("DELETE", "/channels/*")`. */
  requestsTo(method: Method, path: string): TestRequest[] {
    const matches = pattern(path);
    return this.requests.filter((request) => request.method === method && matches.test(request.path));
  }

  /** What the bot sent with `guild.shard.send()`, the oldest first. Members and the status of voice channels are answered by themselves. For other answers, use `bot.event()`. */
  get payloads(): readonly GatewayPayload[] {
    return this.#payloads;
  }

  /** Forgets the messages and requests so far, for the next test. The server and its people stay. */
  clear(): void {
    this.#payloads.length = 0;
    this.#discord.requests.length = 0;
    this.#discord.messages.clear();
    this.#discord.replies.clear();
  }

  // What Discord answers

  /**
   * Sets what Discord answers to a request, as in its documentation. "*" stands for any ID. Pass a function
   * to decide for each request. Needed for less common requests, and the test tells you which.
   */
  answer(method: Method, path: string, answer: TestAnswer): void {
    this.#discord.answer(method, path, answer);
  }

  /** Lets a request fail, to test what the bot does then. */
  refuse(method: Method, path: string, { status = 403, code = 50013, message = "Missing Permissions" }: TestRefusal = {}): void {
    this.answer(method, path, () => {
      throw new Refusal(status, code, message);
    });
  }

  /**
   * Waits until the bot has nothing left to do, or only waits for something such as a click. All functions
   * here do this by themselves, so it is only needed after you changed the time. Fails with the first error
   * in one of the bot's handlers.
   */
  async settle(): Promise<void> {
    let late = false;
    const timer = startTimer(() => {
      late = true;
      this.#wake();
    }, this.#timeout * 1000);
    try {
      for (;;) {
        const woken = new Promise<void>((resolve) => this.#waiting.add(resolve));
        // Everything that can go on right away has done so after this.
        await new Promise((resolve) => soon(resolve));
        const busy = [...this.#jobs].find(({ waiting }) => !waiting);
        if (!busy && !this.#discord.pending) break;
        if (late) {
          const what = busy?.name ?? "A request";
          throw new AypaError(`${what} is not done after ${this.#timeout} seconds. Set a longer timeout in testBot(), or replace the timers`);
        }
        // Requests end without a message, but never take long.
        if (busy && !this.#discord.pending) await woken;
      }
    } finally {
      stopTimer(timer);
    }
    const [error] = this.#errors.splice(0);
    if (error) throw error;
  }

  /** Ends everything the bot is still waiting for. Do this after the last test, or it takes a while to end. */
  close(): void {
    this.client.close();
    this.#connected = false;
  }

  // For the client

  /** @internal */
  async start({ botPermissions, timeout = DEFAULT_TIMEOUT }: TestBotOptions): Promise<void> {
    if (!(timeout > 0)) throw new AypaError(`"timeout" has to be above 0, got ${timeout}`);
    this.#timeout = timeout;
    if (!this.#connected) await this.client.connect();
    if (botPermissions !== undefined) {
      this.#appPermissions = resolvePermissions(botPermissions);
      const { botRole } = this.#discord;
      botRole.permissions = String(this.#appPermissions);
      this.client.cache.setRole(this.guildId, copy(botRole));
    }
    await this.settle();
  }

  /** @internal */
  connect(): void {
    if (this.#connected) throw new AypaError("The client is already connected or connecting");
    this.#connected = true;
    const { botUser, guild, members, channels } = this.#discord;
    const loads = this.client.hasIntent("guilds");
    this.#receive("READY", {
      v: 10,
      user: botUser,
      guilds: loads ? [{ id: guild.id, unavailable: true }] : [],
      session_id: "test",
      resume_gateway_url: "wss://gateway.discord.gg",
      application: { id: botUser.id, flags: 0 },
    });
    if (!loads) return;
    const all = [...channels.values()].filter(({ guild_id }) => guild_id);
    this.#receive("GUILD_CREATE", {
      ...this.#discord.fullGuild(),
      joined_at: new Date().toISOString(),
      large: false,
      member_count: members.size,
      members: [...members.values()],
      channels: all.filter(({ thread_metadata }) => !thread_metadata),
      threads: all.filter(({ thread_metadata }) => thread_metadata),
      presences: [],
      voice_states: [],
      stage_instances: [],
      guild_scheduled_events: [],
    } as unknown as GatewayEvents["GUILD_CREATE"]);
  }

  /** @internal */
  request(...args: Parameters<FakeDiscord["request"]>): Promise<unknown> {
    return this.#discord.request(...args);
  }

  /** @internal */
  sendMembers(guildId: string, { user_ids: ids, nonce }: { user_ids?: string[]; nonce?: string }): void {
    const members = [...this.#discord.members.values()].filter(({ user }) => !ids || ids.includes(user.id));
    const chunk = { guild_id: guildId, members, chunk_index: 0, chunk_count: 1, nonce };
    // Discord answers later, never before the request has ended.
    soon(() => this.#receive("GUILD_MEMBERS_CHUNK", chunk as GatewayEvents["GUILD_MEMBERS_CHUNK"]));
  }

  /** @internal */
  send(payload: GatewayPayload): void {
    this.#payloads.push(copy(payload));
    if (payload.op === 43) {
      const channels = [...this.#discord.voiceStatus].map(([id, status]) => ({ id, status }));
      // A command that waits for this is not waiting for a person.
      this.#discord.pending++;
      soon(() => {
        this.#discord.pending--;
        this.#receive("CHANNEL_INFO", { guild_id: this.guildId, channels });
      });
    }
    if (payload.op !== 8) return;
    const { guild_id: guildId, user_ids: ids, ...rest } = payload.d as GatewayRequests[8] & { user_ids?: string | string[] };
    this.sendMembers(guildId, { ...rest, user_ids: typeof ids === "string" ? [ids] : ids });
  }

  #receive<T extends keyof GatewayEvents>(t: T, d: GatewayEvents[T]): void {
    this.#access.receive({ op: 0, t, s: ++this.#sequence, d: copy(d) } as GatewayPacket);
  }

  /** Takes the place of the client's own `emit()`, to know when the listeners are done. */
  #emit(event: keyof ClientEvents, ...args: unknown[]): boolean {
    // Listeners from `once()` take themselves off the list when they run.
    const listeners = this.client.rawListeners(event) as ((...args: unknown[]) => unknown)[];
    if (event === "error") this.#errors.push(toError(args[0]));
    for (const listener of listeners) {
      const run = async () => void (await Reflect.apply(listener, this.client, args));
      const failed = event === "error" ? () => {} : (error: unknown) => void this.client.emit("error", toError(error));
      void this.#track(`A listener for "${event}"`, run).catch(failed);
    }
    return listeners.length > 0;
  }

  #wake(): void {
    for (const resolve of this.#waiting) resolve();
    this.#waiting.clear();
  }

  /** @internal */
  track(name: string, run: () => Promise<void>): Promise<void> {
    return this.#track(name, run);
  }

  async #track(name: string, run: () => Promise<void>): Promise<void> {
    const job: Job = { name, waiting: 0 };
    this.#jobs.add(job);
    try {
      await this.#current.run(job, run);
    } finally {
      this.#jobs.delete(job);
      this.#wake();
    }
  }

  // Interactions

  #place({ by = this.tester, channel, direct = false, locale = "en-US" }: Actor): Place {
    // The person may have changed since the test got them.
    const person = this.member(by.id);
    if (direct && channel) throw new AypaError('Use either "channel" or "direct"');
    const channelId = direct ? this.#discord.directChannel(person.id).id : (channel?.id ?? this.#channelId);
    return { by: person, channelId, direct, locale, guildId: direct ? undefined : this.guildId };
  }

  /** Finds events that a bot would never get. */
  #need(event: keyof ClientEvents): void {
    const needed = NEEDED_INTENTS[event];
    if (needed && !needed.some((name) => this.client.hasIntent(name))) {
      throw new AypaError(`Discord only sends ${event} with the ${needed.join(" or ")} intent`);
    }
  }

  #token(): string {
    return `test-${this.#discord.id()}`;
  }

  async #interact(part: LooseInteraction, { by, channelId, direct, locale, guildId }: Place, name: string, token = this.#token(), message?: StoredMessage): Promise<TestReply> {
    if (!this.#connected) throw new AypaError("Use testBot() first");
    const channel = this.#discord.channels.get(channelId);
    if (!channel) throw new AypaError(`The channel "${channelId}" does not exist anymore`);
    const id = this.#discord.id();
    const metadata = { id, type: part.type, user: by.raw.user, authorizing_integration_owners: {} };
    const reply = this.#discord.addReply(token, channelId, { metadata, userId: by.id, thinking: false, followUps: [], message });
    const botId = this.#discord.botUser.id;
    const raw = {
      ...part,
      id,
      application_id: botId,
      token,
      version: 1,
      ...(direct ? { user: by.raw.user } : { guild_id: guildId, guild_locale: "en-US", member: this.#withPermissions(by) }),
      channel: { id: channel.id, type: channel.type, name: channel.name },
      channel_id: channel.id,
      locale,
      app_permissions: String(this.#appPermissions),
      attachment_size_limit: 20 * 1024 * 1024,
      entitlements: [],
      context: direct ? 1 : 0,
      authorizing_integration_owners: direct ? {} : { "0": guildId },
    };
    void this.#track(name, () => this.#access.interact(copy(raw) as unknown as RawInteraction));
    await this.settle();
    return new TestReply(reply);
  }

  #useComponent(stored: StoredMessage, data: object, { by, locale }: TestClickOptions, name: string): Promise<TestReply> {
    const direct = this.#guildOf(stored) === undefined;
    const person = by ?? (stored.userId ? this.#personOf(stored.userId) : undefined);
    const place = this.#place({ ...(person && { by: person }), ...(locale && { locale }), direct });
    if (stored.raw.flags! & 64 && place.by.id !== stored.userId) throw new AypaError(`${place.by.displayName} cannot see this message`);
    return this.#interact({ type: 3, data, message: stored.raw }, { ...place, channelId: stored.raw.channel_id }, name, undefined, stored);
  }

  #findMessage(on: TestReply | TestMessage | undefined, what: string, matches: (message: TestMessage) => boolean): StoredMessage {
    const chosen = on instanceof TestReply ? on.message : on;
    if (on && !chosen) throw new AypaError(`There is no ${what}, because the bot has not replied`);
    const messages = chosen ? [chosen] : this.messages.reverse();
    const found = messages.find((message) => !message.deleted && matches(message));
    if (found) return this.#discord.messages.get(found.id)!;
    const buttons = messages.flatMap((message) => message.buttons.map(({ id, label }) => label ?? id));
    throw new AypaError(`There is no ${what}${buttons.length ? `. The buttons are ${[...new Set(buttons)].join(", ")}` : ""}`);
  }

  #personOf(userId: string): Member {
    return this.member(userId);
  }

  #guildOf({ raw }: StoredMessage): string | undefined {
    return this.#discord.channels.get(raw.channel_id)?.guild_id;
  }

  #channelOf(id: string): Channel {
    return this.client.channels.get(id) ?? new Channel(this.client, copy(this.#discord.channels.get(id)!));
  }

  #isThinking(raw: RawMessage): boolean {
    return [...this.#discord.replies.values()].some(({ message, thinking }) => thinking && message?.raw === raw);
  }

  #withPermissions(member: Member) {
    return { ...member.raw, permissions: String(this.#discord.permissionsOf(member.id)) };
  }

  /** Finds commands that Discord would not even show to this person. */
  #checkAccess(name: string, body: { default_member_permissions?: string | null; contexts?: number[] }, { by, direct }: Place): void {
    if (direct) {
      if (body.contexts && !body.contexts.includes(1)) throw new AypaError(`"${name}" only works in servers`);
      return;
    }
    if (body.default_member_permissions == null) return;
    const allowed = this.#discord.permissionsOf(by.id);
    const needed = BigInt(body.default_member_permissions);
    if (allowed & Permissions.Administrator || (needed && (allowed & needed) === needed)) return;
    const names = Object.entries(Permissions).filter(([, bit]) => needed & bit).map(([permission]) => permission);
    throw new AypaError(
      `Discord does not show "${name}" to ${by.displayName}, because it is for people with ${names.join(", ") || "Administrator"}. Use it as bot.owner, or as someone with these permissions`,
    );
  }

  /** Turns the values of a command into what Discord sends, and finds the ones it would not accept. */
  #fill(command: string, definitions: any[], values: Readonly<Record<string, TestOptionValue | undefined>>, resolved: RawResolved, guildId: string | undefined): RawCommandOption[] {
    const unknown = Object.keys(values).find((name) => !definitions.some((definition) => definition.name === name));
    if (unknown) throw new AypaError(`"${command}" has no option "${unknown}". It has ${definitions.map(({ name }) => name).join(", ") || "none"}`);
    return definitions.flatMap((definition) => {
      const { name, type, required, choices } = definition;
      const value = values[name];
      if (value === undefined) {
        if (required) throw new AypaError(`"${command}" needs the option "${name}"`);
        return [];
      }
      const wrong = (needed: string) => new AypaError(`The option "${name}" of "${command}" has to be ${needed}`);
      if (type === 3 || type === 4 || type === 5 || type === 10) {
        const kind = type === 3 ? "string" : type === 5 ? "boolean" : "number";
        if (typeof value !== kind || (type === 4 && !Number.isInteger(value))) throw wrong(type === 4 ? "a whole number" : `a ${kind}`);
        const { min_value: min = -Infinity, max_value: max = Infinity, min_length: shortest = 0, max_length: longest = 6000 } = definition;
        if (typeof value === "number" && (value < min || value > max)) throw wrong(`from ${min} to ${max}`);
        if (typeof value === "string" && (value.length < shortest || value.length > longest)) throw wrong(`from ${shortest} to ${longest} characters long`);
        if (choices && !choices.some((choice: { value: unknown }) => choice.value === value)) {
          throw wrong(`one of ${choices.map((choice: { value: unknown }) => choice.value).join(", ")}`);
        }
        return [{ name, type, value: value as string | number | boolean }];
      }
      const kind = kindOf(value);
      const fits = type === 9 ? kind === "user" || kind === "role" : kind === LAYOUT_TYPES[type as keyof typeof LAYOUT_TYPES];
      if (!fits) throw wrong(type === 11 ? "a file, such as { name, data }" : `a ${type === 9 ? "member or role" : type === 6 ? "member" : LAYOUT_TYPES[type as 7]}, for example from bot.add…()`);
      return [{ name, type, value: this.#resolve(value as Member, resolved, guildId) }];
    });
  }

  /** Adds something to what an interaction carries, and returns its ID. */
  #resolve(value: Member | User | Role | Channel | TestFile, resolved: RawResolved, guildId: string | undefined): string {
    switch (kindOf(value)) {
      case "role": {
        const { raw, id } = value as Role;
        (resolved.roles ??= {})[id] = copy(this.#discord.roles.get(id) ?? raw);
        return id;
      }
      case "channel": {
        const { raw, id } = value as Channel;
        const { type, name, parent_id, thread_metadata } = raw;
        (resolved.channels ??= {})[id] = defined({ id, type, name, parent_id, thread_metadata, permissions: String(Permissions.Administrator) });
        return id;
      }
      case "attachment": {
        const attachment = this.#discord.attachment(value as TestFile);
        (resolved.attachments ??= {})[attachment.id] = attachment;
        return attachment.id;
      }
      default: {
        const { id } = value as Member | User;
        const user = this.#discord.users.get(id) ?? (value instanceof Member ? value.raw.user : (value as User).raw);
        (resolved.users ??= {})[id] = copy(user);
        const member = guildId && this.#discord.members.get(id);
        if (member) {
          const { user: _, ...rest } = member;
          (resolved.members ??= {})[id] = copy({ ...rest, permissions: String(this.#discord.permissionsOf(id)) });
        }
        return id;
      }
    }
  }

  /** The values of a menu, in a message or a form. */
  #pick(what: string, menu: any, picked: readonly unknown[], resolved: RawResolved, guildId: string | undefined): string[] {
    const { min_values: min = 1, max_values: max = 1, options } = menu;
    if (picked.length < min || picked.length > max) throw new AypaError(`${what} needs ${min === max ? min : `${min} to ${max}`} choices, got ${picked.length}`);
    return picked.map((value) => {
      if (typeof value !== "string") return this.#resolve(value as Member, resolved, guildId);
      if (options && !options.some((option: { value: string }) => option.value === value)) {
        throw new AypaError(`${what} has no option "${value}". It has ${options.map((option: { value: string }) => option.value).join(", ")}`);
      }
      return value;
    });
  }

  #field(name: string, field: any, value: TestFieldValue | undefined, resolved: RawResolved, guildId: string | undefined): object {
    const what = `The field "${name}"`;
    const wrong = (needed: string) => new AypaError(`${what} has to be ${needed}`);
    const optional = field.required === false || field.type === 23;
    // Discord fills in what the form had from the start.
    const empty = value === undefined || (Array.isArray(value) && !value.length);
    if (empty && !optional && field.value === undefined && field.default === undefined) throw new AypaError(`${what} is required`);
    switch (field.type) {
      case 4: {
        const text = value ?? field.value ?? "";
        if (typeof text !== "string") throw wrong("a text");
        const { min_length: min = 0, max_length: max = 4000 } = field;
        if ((text || !optional) && (text.length < min || text.length > max)) throw wrong(`from ${min} to ${max} characters long`);
        return { value: text };
      }
      case 21:
        if (value !== undefined && !field.options.some((option: { value: string }) => option.value === value)) {
          throw wrong(`one of ${field.options.map((option: { value: string }) => option.value).join(", ")}`);
        }
        return { value: value ?? null };
      case 23:
        if (value !== undefined && typeof value !== "boolean") throw wrong("true or false");
        return { value: value ?? field.default ?? false };
      case 28:
        if (value !== undefined && typeof value !== "number") throw wrong("a number, such as 0x439cfb");
        return { value: value ?? field.default ?? null };
      default: {
        if (empty) return { values: [] };
        const list = Array.isArray(value) ? value : [value];
        const max = field.max_values ?? (field.type === 22 ? field.options.length : 1);
        return { values: this.#pick(what, { ...field, max_values: max }, list, resolved, guildId) };
      }
    }
  }
}

interface Place {
  by: Member;
  channelId: string;
  direct: boolean;
  locale: string;
  /** Undefined in direct messages. */
  guildId: string | undefined;
}

function findButton(message: TestMessage, name: string) {
  return message.buttons.find(({ id }) => id === name) ?? message.buttons.find(({ label }) => label === name);
}

function kindOf(value: unknown): "user" | "role" | "channel" | "attachment" | undefined {
  if (value instanceof Role) return "role";
  if (value instanceof Channel) return "channel";
  if (typeof value !== "object" || value === null) return undefined;
  return "data" in value ? "attachment" : "id" in value ? "user" : undefined;
}

/** Without the parts that are undefined. */
function defined<T extends object>(value: T): { [K in keyof T]: Exclude<T[K], undefined> } {
  return Object.fromEntries(Object.entries(value).filter(([, part]) => part !== undefined)) as never;
}
