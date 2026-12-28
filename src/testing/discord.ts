import type { Client } from "../client.js";
import { AypaError, DiscordAPIError } from "../errors.js";
import type { Method, RequestOptions } from "../rest/rest.js";
import { parseRoute } from "../rest/route.js";
import { ALL_PERMISSIONS, type PermissionInput, Permissions, resolvePermissions } from "../structures/permissions.js";
import type { RawChannel, RawGuild, RawMember, RawMessage, RawMessageBody, RawModal, RawRole, RawUser } from "../types/index.js";
import type { SentFile, StoredMessage, StoredReply } from "./messages.js";

const DISCORD_EPOCH = 1_420_070_400_000n;
const EPHEMERAL = 64;
/** What Discord allows in a message. */
const MAX_CONTENT = 2000;
const MAX_EMBEDS = 10;

/** A request your bot made. */
export interface TestRequest {
  /** The HTTP method. */
  method: Method;
  /** For example `/guilds/123/bans/456`. */
  path: string;
  /** What was sent, in Discord's own format. */
  body: any;
  /** What stands after the "?" in the address. */
  query: NonNullable<RequestOptions["query"]>;
  /** The reason for the audit log. */
  reason: string | undefined;
}

/** What Discord answers, or a function that decides it for each request. */
export type TestAnswer = unknown | ((request: TestRequest) => unknown);

type Route = (request: TestRequest, ids: string[], files: SentFile[]) => unknown;

/** An imitation of Discord: one server, its people, and the requests bots make the most. */
export class FakeDiscord {
  readonly #client: Client;
  #lastId = (BigInt(Date.now()) - DISCORD_EPOCH) << 22n;
  readonly requests: TestRequest[] = [];
  /** How many requests are not answered yet. */
  pending = 0;
  /** Problems that a bot might not notice itself. */
  onProblem: (error: Error) => void = () => {};

  readonly users = new Map<string, RawUser>();
  readonly members = new Map<string, RawMember>();
  readonly roles = new Map<string, RawRole>();
  readonly channels = new Map<string, RawChannel>();
  readonly messages = new Map<string, StoredMessage>();
  readonly replies = new Map<string, StoredReply>();
  readonly #bans = new Map<string, { user: RawUser; reason: string | null }>();
  readonly #commands = new Map<string, object[]>();
  readonly #answers: { method: Method; path: RegExp; answer: TestAnswer }[] = [];

  readonly botUser: RawUser;
  readonly owner: RawUser;
  guild: RawGuild;

  constructor(client: Client) {
    this.#client = client;
    this.botUser = this.addUser("test-bot", { bot: true });
    this.owner = this.addUser("owner");
    const id = this.id();
    this.guild = {
      id,
      name: "Test server",
      icon: null,
      splash: null,
      discovery_splash: null,
      banner: null,
      description: null,
      owner_id: this.owner.id,
      features: [],
      roles: [],
      emojis: [],
      stickers: [],
      afk_channel_id: null,
      afk_timeout: 300,
      system_channel_id: null,
      system_channel_flags: 0,
      rules_channel_id: null,
      public_updates_channel_id: null,
      safety_alerts_channel_id: null,
      verification_level: 0,
      default_message_notifications: 0,
      explicit_content_filter: 0,
      mfa_level: 0,
      nsfw_level: 0,
      application_id: null,
      vanity_url_code: null,
      premium_tier: 0,
      premium_progress_bar_enabled: false,
      preferred_locale: "en-US",
    };
    const everyone = ["ViewChannel", "SendMessages", "ReadMessageHistory", "AddReactions", "UseApplicationCommands", "Connect", "Speak"] as const;
    this.addRole({ id, name: "@everyone", permissions: everyone, position: 0 });
    this.guild.system_channel_id = this.addChannel({ name: "general" }).id;
    this.addMember(this.owner);
    const top = this.addRole({ name: "test-bot", permissions: ["Administrator"], position: 1000, managed: true });
    this.addMember(this.botUser, { roles: [top.id] });
  }

  /** A new ID, as if it was made now. */
  id(): string {
    return String((this.#lastId += 1n));
  }

  addUser(name: string, extra: Partial<RawUser> = {}): RawUser {
    const user = { id: extra.id ?? this.id(), username: name, discriminator: "0", global_name: null, avatar: null, ...extra };
    this.users.set(user.id, user);
    return user;
  }

  addMember(user: RawUser, extra: Partial<RawMember> = {}): RawMember {
    const member: RawMember = { nick: null, avatar: null, roles: [], joined_at: new Date().toISOString(), flags: 0, deaf: false, mute: false, ...extra, user };
    this.members.set(user.id, member);
    return member;
  }

  addRole({ permissions = [], ...extra }: Partial<Omit<RawRole, "permissions">> & { permissions?: PermissionInput }): RawRole {
    const role: RawRole = {
      id: this.id(),
      name: "new role",
      color: 0,
      colors: { primary_color: extra.color ?? 0, secondary_color: null, tertiary_color: null },
      hoist: false,
      // Above the ones before it, and below the bot's own.
      position: this.roles.size,
      managed: false,
      mentionable: false,
      flags: 0,
      ...extra,
      permissions: String(resolvePermissions(permissions)),
    };
    this.roles.set(role.id, role);
    return role;
  }

  addChannel(extra: Partial<RawChannel>): RawChannel {
    const channel: RawChannel = {
      id: this.id(),
      type: 0,
      name: "new-channel",
      topic: null,
      position: this.channels.size,
      parent_id: null,
      nsfw: false,
      permission_overwrites: [],
      rate_limit_per_user: 0,
      last_message_id: null,
      guild_id: this.guild.id,
      ...extra,
    };
    this.channels.set(channel.id, channel);
    return channel;
  }

  /** The direct messages with someone. */
  directChannel(userId: string): RawChannel {
    const existing = [...this.channels.values()].find(({ type, recipients }) => type === 1 && recipients?.[0]?.id === userId);
    if (existing) return existing;
    const user = this.users.get(userId);
    if (!user) throw this.#unknown("User", 10013);
    const channel: RawChannel = { id: this.id(), type: 1, recipients: [user], last_message_id: null };
    this.channels.set(channel.id, channel);
    return channel;
  }

  addMessage(raw: Partial<RawMessage> & Pick<RawMessage, "channel_id" | "author">, files: SentFile[] = []): StoredMessage {
    const message: StoredMessage = {
      deleted: false,
      files,
      raw: {
        id: this.id(),
        content: "",
        timestamp: new Date().toISOString(),
        edited_timestamp: null,
        tts: false,
        mention_everyone: false,
        mentions: [],
        mention_roles: [],
        attachments: [],
        embeds: [],
        components: [],
        pinned: false,
        type: 0,
        flags: 0,
        ...raw,
      },
    };
    this.messages.set(message.raw.id, message);
    return message;
  }

  /** What someone may do in the whole server. */
  permissionsOf(userId: string): bigint {
    if (userId === this.guild.owner_id) return ALL_PERMISSIONS;
    const ids = [this.guild.id, ...(this.members.get(userId)?.roles ?? [])];
    const all = ids.reduce((bits, id) => bits | BigInt(this.roles.get(id)?.permissions ?? 0), 0n);
    return all & Permissions.Administrator ? ALL_PERMISSIONS : all;
  }

  /** The server with its roles, as Discord sends it. */
  fullGuild(): RawGuild {
    return copy({ ...this.guild, roles: [...this.roles.values()] });
  }

  /** Later answers go before earlier ones, and before those of this class. */
  answer(method: Method, path: string, answer: TestAnswer): void {
    this.#answers.unshift({ method, path: pattern(path), answer });
  }

  async request(method: Method, path: string, options: RequestOptions): Promise<unknown> {
    this.pending++;
    try {
      const [clean = "", search] = path.split("?", 2);
      const query = { ...Object.fromEntries(new URLSearchParams(search)), ...options.query };
      const body = options.body instanceof FormData ? options.body : copy(options.body);
      const request: TestRequest = { method, path: clean, body, query, reason: options.reason };
      this.requests.push(request);
      const result = await this.#respond(request, [...(options.files ?? [])]);
      return copy(result);
    } catch (error) {
      // Discord's own errors get the real method and route, which refuse() and the routes do not know.
      if (error instanceof Refusal) {
        throw new DiscordAPIError(error.status, error.code, method, parseRoute(path).route, error.message);
      }
      throw error;
    } finally {
      this.pending--;
    }
  }

  async #respond(request: TestRequest, files: SentFile[]): Promise<unknown> {
    const { method, path } = request;
    const prepared = this.#answers.find((answer) => answer.method === method && answer.path.test(path));
    if (prepared) {
      const { answer } = prepared;
      const result = typeof answer === "function" ? await answer(request) : answer;
      if (result instanceof Error) throw result;
      return result;
    }
    for (const [routeMethod, routePath, route] of this.#routes) {
      const match = routeMethod === method && routePath.exec(path);
      if (match) return route(request, match.slice(1).map(decodeURIComponent), files);
    }
    const error = new AypaError(`The test has no answer for ${method} ${path}. Prepare one: bot.answer("${method}", "${path}", …)`);
    this.onProblem(error);
    throw error;
  }

  readonly #routes: [Method, RegExp, Route][] = (
    [
      ["GET", "/applications/@me", () => this.#application],
      ["PATCH", "/applications/@me", ({ body }) => Object.assign(this.#application, body)],
      ["GET", "/applications/*/commands", () => this.#commands.get("") ?? []],
      ["PUT", "/applications/*/commands", ({ body }) => this.#publish("", body)],
      ["GET", "/applications/*/guilds/*/commands", (_, [, guildId = ""]) => this.#commands.get(guildId) ?? []],
      ["PUT", "/applications/*/guilds/*/commands", ({ body }, [, guildId = ""]) => this.#publish(guildId, body)],
      ["POST", "/interactions/*/*/callback", ({ body, query }, [, token = ""], files) => this.#respondTo(token, body, files, query)],
      ["POST", "/webhooks/*/*", ({ body }, [, token = ""], files) => this.#followUp(token, body, files)],
      ["GET", "/webhooks/*/*/messages/*", (_, [, token = "", id = ""]) => this.#webhookMessage(token, id).raw],
      ["PATCH", "/webhooks/*/*/messages/*", ({ body }, [, token = "", id = ""], files) => this.#editReply(token, id, body, files)],
      ["DELETE", "/webhooks/*/*/messages/*", (_, [, token = "", id = ""]) => void (this.#webhookMessage(token, id).deleted = true)],

      ["GET", "/users/@me", () => this.botUser],
      ["PATCH", "/users/@me", ({ body }) => Object.assign(this.botUser, body)],
      ["POST", "/users/@me/channels", ({ body }) => this.directChannel(body.recipient_id)],
      ["GET", "/users/*", (_, [id = ""]) => this.users.get(id) ?? this.#fail("User", 10013)],

      ["GET", "/channels/*", (_, [id = ""]) => this.#channel(id)],
      ["PATCH", "/channels/*", ({ body }, [id = ""]) => this.#changeChannel(id, body)],
      ["DELETE", "/channels/*", (_, [id = ""]) => this.#deleteChannel(id)],
      ["POST", "/channels/*/typing", (_, [id = ""]) => void this.#channel(id)],
      ["POST", "/channels/*/messages", ({ body }, [id = ""], files) => this.#send(id, body, files).raw],
      ["GET", "/channels/*/messages", ({ query }, [id = ""]) => this.#listMessages(id, query)],
      ["POST", "/channels/*/messages/bulk-delete", ({ body }, [id = ""]) => {
        for (const messageId of body.messages) this.#message(id, messageId).deleted = true;
      }],
      ["GET", "/channels/*/messages/*", (_, [id = "", messageId = ""]) => this.#message(id, messageId).raw],
      ["PATCH", "/channels/*/messages/*", ({ body }, [id = "", messageId = ""], files) => this.#edit(this.#message(id, messageId), body, files)],
      ["DELETE", "/channels/*/messages/*", (_, [id = "", messageId = ""]) => void (this.#message(id, messageId).deleted = true)],
      ["POST", "/channels/*/messages/*/crosspost", (_, [id = "", messageId = ""]) => this.#message(id, messageId).raw],
      ["PUT", "/channels/*/messages/pins/*", (_, [id = "", messageId = ""]) => void (this.#message(id, messageId).raw.pinned = true)],
      ["DELETE", "/channels/*/messages/pins/*", (_, [id = "", messageId = ""]) => void (this.#message(id, messageId).raw.pinned = false)],
      ["PUT", "/channels/*/messages/*/reactions/*/@me", (_, [id = "", messageId = ""]) => void this.#message(id, messageId)],
      ["POST", "/channels/*/messages/*/threads", ({ body }, [id = "", messageId = ""]) => this.#thread(id, body, this.#message(id, messageId).raw.id)],
      ["POST", "/channels/*/threads", ({ body }, [id = ""]) => this.#thread(id, body)],
      ["PUT", "/channels/*/thread-members/*", (_, [id = ""]) => void this.#channel(id)],

      ["GET", "/guilds/*", () => this.fullGuild()],
      ["PATCH", "/guilds/*", ({ body }) => {
        Object.assign(this.guild, body);
        this.#client.cache.updateGuild(this.fullGuild());
        return this.fullGuild();
      }],
      ["GET", "/guilds/*/channels", () => [...this.channels.values()].filter((channel) => channel.guild_id && !isThread(channel))],
      ["POST", "/guilds/*/channels", ({ body }) => this.#cacheChannel(this.addChannel(body))],
      ["GET", "/guilds/*/roles", () => [...this.roles.values()]],
      ["POST", "/guilds/*/roles", ({ body }) => this.#cacheRole(this.addRole({ ...body, permissions: BigInt(body?.permissions ?? 0) }))],
      ["PATCH", "/guilds/*/roles/*", ({ body }, [, id = ""]) => this.#cacheRole(Object.assign(this.#role(id), body))],
      ["DELETE", "/guilds/*/roles/*", (_, [, id = ""]) => {
        this.#role(id);
        this.roles.delete(id);
        for (const member of this.members.values()) member.roles = member.roles.filter((roleId) => roleId !== id);
        this.#client.cache.removeRole(this.guild.id, id);
      }],
      ["GET", "/guilds/*/members", ({ query }) => this.#listMembers(query)],
      ["GET", "/guilds/*/members/search", ({ query }) => this.#searchMembers(query)],
      ["GET", "/guilds/*/members/*", (_, [, id = ""]) => this.#member(id)],
      ["PATCH", "/guilds/*/members/*", ({ body }, [, id = ""]) => this.#changeMember(id === "@me" ? this.botUser.id : id, body)],
      ["DELETE", "/guilds/*/members/*", (_, [, id = ""]) => {
        this.#member(id);
        this.removeMember(id);
      }],
      ["PUT", "/guilds/*/members/*/roles/*", (_, [, id = "", roleId = ""]) => {
        this.#role(roleId);
        this.#changeMember(id, { roles: [...new Set([...this.#member(id).roles, roleId])] });
      }],
      ["DELETE", "/guilds/*/members/*/roles/*", (_, [, id = "", roleId = ""]) => {
        this.#changeMember(id, { roles: this.#member(id).roles.filter((other) => other !== roleId) });
      }],
      ["GET", "/guilds/*/bans", () => [...this.#bans.values()]],
      ["GET", "/guilds/*/bans/*", (_, [, id = ""]) => this.#bans.get(id) ?? this.#fail("Ban", 10026)],
      ["PUT", "/guilds/*/bans/*", ({ reason }, [, id = ""]) => this.#ban(id, reason)],
      ["DELETE", "/guilds/*/bans/*", (_, [, id = ""]) => void (this.#bans.delete(id) || this.#fail("Ban", 10026))],
      ["POST", "/guilds/*/bulk-ban", ({ body, reason }) => {
        for (const id of body.user_ids) this.#ban(id, reason);
        return { banned_users: body.user_ids, failed_users: [] };
      }],
    ] satisfies [Method, string, Route][]
  ).map(([method, path, route]) => [method, pattern(path), route]);

  readonly #applicationData: { value?: Record<string, unknown> } = {};
  get #application(): Record<string, unknown> {
    return (this.#applicationData.value ??= { id: this.botUser.id, name: "test-bot", description: "", owner: this.owner, team: null });
  }

  #publish(guildId: string, commands: object[]): object[] {
    const saved = commands.map((command) => ({ id: this.id(), application_id: this.botUser.id, version: this.id(), ...command }));
    this.#commands.set(guildId, saved);
    return saved;
  }

  // Replies

  #reply(token: string): StoredReply {
    return this.replies.get(token) ?? this.#fail("Webhook", 10015);
  }

  #respondTo(token: string, { type, data = {} }: { type: number; data?: any }, files: SentFile[], query: TestRequest["query"]): unknown {
    const reply = this.#reply(token);
    if (type === 4) reply.message = this.#replyMessage(reply, data, files);
    else if (type === 5) {
      reply.message = this.#replyMessage(reply, data, files, true);
      reply.thinking = true;
    } else if (type === 7) this.#edit(reply.message!, data, files);
    else if (type === 8) reply.choices = data.choices;
    else if (type === 9) {
      const { custom_id: id, title, components } = data as RawModal;
      reply.form = { id, title, fields: Object.fromEntries(components.map(({ label, component }) => [component.custom_id, { ...component, label }])) };
    }
    return query.with_response ? { interaction: { response_message_id: reply.message?.raw.id } } : undefined;
  }

  #replyMessage(reply: StoredReply, body: RawMessageBody, files: SentFile[], empty = false): StoredMessage {
    const channel = reply.message?.raw.channel_id ?? this.#replyChannels.get(reply)!;
    const message = this.#create(channel, body, files, empty);
    message.userId = reply.userId;
    return message;
  }

  /** Where someone used a command. */
  readonly #replyChannels = new WeakMap<StoredReply, string>();

  /** Gets ready for the answers to a command, click or form. */
  addReply(token: string, channelId: string, reply: StoredReply): StoredReply {
    this.replies.set(token, reply);
    this.#replyChannels.set(reply, channelId);
    return reply;
  }

  #followUp(token: string, body: RawMessageBody, files: SentFile[]): RawMessage {
    const reply = this.#reply(token);
    const message = this.#replyMessage(reply, body, files);
    reply.followUps.push(message);
    return message.raw;
  }

  #webhookMessage(token: string, id: string): StoredMessage {
    const reply = this.#reply(token);
    const message = id === "@original" ? reply.message : this.messages.get(id);
    return message && !message.deleted ? message : this.#fail("Message", 10008);
  }

  #editReply(token: string, id: string, body: RawMessageBody, files: SentFile[]): RawMessage {
    const message = this.#webhookMessage(token, id);
    const reply = this.#reply(token);
    if (message === reply.message) reply.thinking = false;
    return this.#edit(message, body, files);
  }

  // Messages and channels

  #create(channelId: string, body: RawMessageBody, files: SentFile[], empty = false): StoredMessage {
    if (!empty) check(body, files, true);
    const { content, embeds, components, flags = 0, message_reference: reference, poll } = body;
    const replied = reference && this.messages.get(reference.message_id);
    return this.addMessage(
      {
        channel_id: channelId,
        author: this.botUser,
        content: content ?? "",
        embeds: embeds ?? [],
        components: components ?? [],
        flags,
        attachments: files.map((file) => this.attachment(file, (flags & EPHEMERAL) !== 0)),
        ...(reference && { type: 19, message_reference: reference, referenced_message: replied?.raw ?? null }),
        ...(poll && {
          poll: {
            question: poll.question,
            answers: poll.answers.map(({ poll_media }, i) => ({ answer_id: i + 1, poll_media: { text: poll_media.text } })),
            expiry: new Date(Date.now() + (poll.duration ?? 24) * 3_600_000).toISOString(),
            allow_multiselect: poll.allow_multiselect ?? false,
            layout_type: 1,
          },
        }),
      },
      files,
    );
  }

  #send(channelId: string, body: RawMessageBody, files: SentFile[]): StoredMessage {
    const channel = this.#channel(channelId);
    // A forwarded message has no content of its own.
    const message = this.#create(channelId, body, files, (body.message_reference as { type?: number } | undefined)?.type === 1);
    channel.last_message_id = message.raw.id;
    return message;
  }

  #edit(message: StoredMessage, body: RawMessageBody, files: SentFile[]): RawMessage {
    check(body, files, false);
    const { raw } = message;
    if (body.content !== undefined) raw.content = body.content ?? "";
    if (body.embeds !== undefined) raw.embeds = body.embeds ?? [];
    if (body.components !== undefined) raw.components = body.components;
    if (body.flags !== undefined) raw.flags = body.flags | ((raw.flags ?? 0) & EPHEMERAL);
    if (body.attachments !== undefined) {
      message.files = files;
      raw.attachments = files.map((file) => this.attachment(file));
    }
    raw.edited_timestamp = new Date().toISOString();
    return raw;
  }

  /** The link holds the file itself, so that a bot can download it without the internet. */
  attachment({ name, data }: SentFile, ephemeral = false): RawMessage["attachments"][number] {
    const bytes = data instanceof Blob ? undefined : Buffer.from(data as Uint8Array);
    const url = `data:application/octet-stream;base64,${bytes?.toString("base64") ?? ""}`;
    return { id: this.id(), filename: name, size: data instanceof Blob ? data.size : bytes!.length, url, proxy_url: url, ephemeral };
  }

  #message(channelId: string, id: string): StoredMessage {
    this.#channel(channelId);
    const message = this.messages.get(id);
    return message && !message.deleted && message.raw.channel_id === channelId ? message : this.#fail("Message", 10008);
  }

  #listMessages(channelId: string, { limit = 50, before, after }: TestRequest["query"]): RawMessage[] {
    this.#channel(channelId);
    return [...this.messages.values()]
      .filter(({ deleted, raw }) => !deleted && raw.channel_id === channelId && !((raw.flags ?? 0) & EPHEMERAL))
      .map(({ raw }) => raw)
      .filter(({ id }) => (!before || BigInt(id) < BigInt(String(before))) && (!after || BigInt(id) > BigInt(String(after))))
      .reverse()
      .slice(0, Number(limit));
  }

  #channel(id: string): RawChannel {
    return this.channels.get(id) ?? this.#fail("Channel", 10003);
  }

  #cacheChannel(channel: RawChannel): RawChannel {
    // As with a real bot, which only remembers open threads.
    if (channel.thread_metadata?.archived) this.#client.cache.removeChannel(channel.id, channel.guild_id);
    else this.#client.cache.setChannel(copy(channel));
    return channel;
  }

  #changeChannel(id: string, { archived, locked, ...body }: any): RawChannel {
    const channel = Object.assign(this.#channel(id), body);
    if (channel.thread_metadata) Object.assign(channel.thread_metadata, copy({ archived, locked }));
    return channel.guild_id ? this.#cacheChannel(channel) : channel;
  }

  #deleteChannel(id: string): RawChannel {
    const channel = this.#channel(id);
    this.channels.delete(id);
    this.#client.cache.removeChannel(id, channel.guild_id);
    return channel;
  }

  #thread(parentId: string, { name, type = 11, message }: { name: string; type?: number; message?: RawMessageBody }, id = this.id()): RawChannel {
    this.#channel(parentId);
    const metadata = { archived: false, auto_archive_duration: 1440, archive_timestamp: new Date().toISOString(), locked: false };
    const thread = this.addChannel({ id, name, type, parent_id: parentId, owner_id: this.botUser.id, thread_metadata: metadata, member_count: 1, message_count: 0 });
    if (message) this.#send(id, message, []);
    return this.#cacheChannel(thread);
  }

  // Roles and members

  #role(id: string): RawRole {
    return this.roles.get(id) ?? this.#fail("Role", 10011);
  }

  #cacheRole(role: RawRole): RawRole {
    this.#client.cache.setRole(this.guild.id, copy(role));
    return role;
  }

  #member(id: string): RawMember {
    return this.members.get(id) ?? this.#fail("Member", 10007);
  }

  #changeMember(id: string, body: Partial<RawMember>): RawMember {
    const member = Object.assign(this.#member(id), body);
    this.#client.cache.setMember(this.guild.id, copy(member));
    return member;
  }

  removeMember(id: string): void {
    this.members.delete(id);
    this.#client.cache.removeMember(this.guild.id, id);
  }

  #ban(id: string, reason: string | undefined): void {
    const user = this.users.get(id) ?? this.#fail("User", 10013);
    this.#bans.set(id, { user, reason: reason ?? null });
    this.removeMember(id);
  }

  #listMembers({ limit = 1, after = "0" }: TestRequest["query"]): RawMember[] {
    return [...this.members.values()]
      .filter(({ user }) => BigInt(user.id) > BigInt(String(after)))
      .sort((a, b) => (BigInt(a.user.id) < BigInt(b.user.id) ? -1 : 1))
      .slice(0, Number(limit));
  }

  #searchMembers({ query = "", limit = 1 }: TestRequest["query"]): RawMember[] {
    const text = String(query).toLowerCase();
    return [...this.members.values()]
      .filter(({ user, nick }) => [user.username, user.global_name, nick].some((name) => name?.toLowerCase().startsWith(text)))
      .slice(0, Number(limit));
  }

  #fail(what: string, code: number): never {
    throw this.#unknown(what, code);
  }

  #unknown(what: string, code: number): Refusal {
    return new Refusal(404, code, `Unknown ${what}`);
  }
}

/** An error from Discord, before it is known which request it is for. */
export class Refusal extends Error {
  constructor(
    readonly status: number,
    readonly code: number,
    message: string,
  ) {
    super(message);
  }
}

/** Finds the mistakes that Discord refuses the most. */
function check(body: RawMessageBody, files: readonly SentFile[], isNew: boolean): void {
  const refuse = (code: number, message: string) => {
    throw new Refusal(400, code, message);
  };
  if ((body.content?.length ?? 0) > MAX_CONTENT) refuse(50035, `Invalid Form Body - content: Must be ${MAX_CONTENT} or fewer in length.`);
  if ((body.embeds?.length ?? 0) > MAX_EMBEDS) refuse(50035, `Invalid Form Body - embeds: Must be ${MAX_EMBEDS} or fewer in length.`);
  const filled = body.content?.trim() || body.embeds?.length || body.components?.length || body.sticker_ids?.length || body.poll || files.length;
  if (isNew && !filled) refuse(50006, "Cannot send an empty message");
}

/** "*" stands for one part of a path. */
export function pattern(path: string): RegExp {
  if (!path.startsWith("/")) throw new AypaError(`API paths must start with "/", got "${path}"`);
  const parts = path.split("/").map((part) => (part === "*" ? "([^/]+)" : part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  return new RegExp(`^${parts.join("/")}$`);
}

/** What arrives after something was sent as JSON. */
export function copy<T>(value: T): T {
  return value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T);
}

function isThread({ type }: RawChannel): boolean {
  return type >= 10 && type <= 12;
}
