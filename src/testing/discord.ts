import { readFile } from "node:fs/promises";
import type { Client } from "../client.js";
import { emojiBody, emojiName, sameEmoji } from "../components/emoji.js";
import { AypaError, DiscordAPIError } from "../errors.js";
import { type FileUpload, fileName, type LocalFile, type Method, type RequestOptions } from "../rest/rest.js";
import { parseRoute } from "../rest/route.js";
import { ALL_PERMISSIONS, type PermissionInput, type PermissionName, Permissions, resolvePermissions } from "../structures/permissions.js";
import { datesOf, isOnRule, wholeSecond } from "../structures/repeat.js";
import { createdAt, idAt } from "../structures/snowflake.js";
import type { RawChannel, RawEventDate, RawGuild, RawInvite, RawMember, RawMessage, RawMessageBody, RawModal, RawRole, RawRunningActivity, RawScheduledEvent, RawUser, RawWebhook } from "../types/index.js";
import type { SentFile, StoredMessage, StoredReply } from "./messages.js";
import { BAN, BULK_BAN, BULK_DELETE, CHANNEL, checkCommand, checkForm, checkLimits, checkMessage, checkTimeout, EVENT, INVITE, invalid, MEMBER, Refusal, refuse, ROLE, WEBHOOK } from "./rules.js";

const DISCORD_EPOCH = 1_420_070_400_000n;
const EPHEMERAL = 64;
const VOICE = 1 << 13;
const DAY = 86_400_000;
const TWO_WEEKS = 14 * DAY;
const HOUR = 3_600_000;
const FORUM_TYPES = [15, 16];
/** Only the flag for the previews of links can be changed on messages of others. */
const NO_PREVIEWS = 1 << 2;
/** The flag of a file that is hidden until someone clicks on it. */
const SPOILER = 1 << 3;
/** The type of the message that Discord writes when something was pinned. */
const PIN_NOTICE = 6;
/** The same for a new thread that belongs to no message. */
const THREAD_NOTICE = 18;
/** What Discord writes by itself after something the bot did. */
export const NOTICES = [PIN_NOTICE, THREAD_NOTICE];
const NOT_DELETABLE = [1, 2, 3, 4, 5, 21];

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

/** Webhooks of all tests by ID and token, because a `Webhook` made from a URL knows no client. */
const webhookOwners = new Map<string, FakeDiscord>();

/** The imitation that a webhook from a URL belongs to. */
export function ownerOfWebhook(path: string): FakeDiscord | undefined {
  return webhookOwners.get(path.split("/").slice(2, 4).join("/"));
}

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
  /** The text below voice channels, by channel ID. */
  readonly voiceStatus = new Map<string, string | null>();
  readonly replies = new Map<string, StoredReply>();
  readonly events = new Map<string, RawScheduledEvent>();
  readonly webhooks = new Map<string, RawWebhook>();
  readonly #invites = new Map<string, RawInvite>();
  readonly activities = new Map<string, RawRunningActivity>();
  readonly #bans = new Map<string, { user: RawUser; reason: string | null }>();
  readonly #commands = new Map<string, object[]>();
  readonly #answers: { method: Method; path: RegExp; answer: TestAnswer }[] = [];

  readonly botUser: RawUser;
  readonly owner: RawUser;
  /** Has what the bot may do. */
  readonly botRole: RawRole;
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
    this.botRole = this.addRole({ name: "test-bot", permissions: ["Administrator"], position: 1000, managed: true, tags: { bot_id: this.botUser.id } });
    this.addMember(this.botUser, { roles: [this.botRole.id] });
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
        ...this.#mentionsIn(raw.content),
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

  /** What someone may do in the whole server, or in a channel. */
  permissionsOf(userId: string, channel?: RawChannel): bigint {
    if (userId === this.guild.owner_id) return ALL_PERMISSIONS;
    const roles = this.members.get(userId)?.roles ?? [];
    let bits = [this.guild.id, ...roles].reduce((all, id) => all | BigInt(this.roles.get(id)?.permissions ?? 0), 0n);
    if (bits & Permissions.Administrator) return ALL_PERMISSIONS;
    if (!channel) return bits;
    // Threads use the settings of the channel they are in.
    const { permission_overwrites: overwrites = [] } = (isThread(channel) && this.channels.get(channel.parent_id ?? "")) || channel;
    for (const matches of [(id: string) => id === this.guild.id, (id: string) => roles.includes(id), (id: string) => id === userId]) {
      const matching = overwrites.filter(({ id }) => matches(id));
      for (const { deny } of matching) bits &= ~BigInt(deny ?? 0);
      for (const { allow } of matching) bits |= BigInt(allow ?? 0);
    }
    return bits & Permissions.ViewChannel ? bits : 0n;
  }

  /** Refuses what the bot may not do. In direct messages, there are no permissions. */
  #need(names: readonly PermissionName[], channel?: RawChannel): void {
    if (channel && !channel.guild_id) return;
    const bits = this.permissionsOf(this.botUser.id, channel);
    if (channel && !(bits & Permissions.ViewChannel)) refuse(50001, "Missing Access", 403);
    const missing = names.filter((name) => !(bits & Permissions[name]));
    if (missing.length) refuse(50013, `Missing Permissions (the bot has no ${missing.join(", ")})`, 403);
  }

  /** The bot can only change what is below its own highest role, and never the owner. */
  #below(position: number, what: string): void {
    const own = Math.max(...this.members.get(this.botUser.id)!.roles.map((id) => this.roles.get(id)?.position ?? 0));
    if (position >= own) refuse(50013, `Missing Permissions (${what} is not below the bot's highest role)`, 403);
  }

  #outranks(userId: string): void {
    if (userId === this.guild.owner_id) refuse(50013, "Missing Permissions (nobody can do this to the owner of the server)", 403);
    const roles = this.members.get(userId)?.roles ?? [];
    if (userId !== this.botUser.id) this.#below(Math.max(0, ...roles.map((id) => this.roles.get(id)?.position ?? 0)), "the highest role of this member");
  }

  #manageRole(id: string): void {
    this.#need(["ManageRoles"]);
    this.#below(this.#role(id).position, `the role "${this.#role(id).name}"`);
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
      const result = await this.#respond(request, await Promise.all((options.files ?? []).map(sentFile)));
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
      ["POST", "/webhooks/*/*", ({ body, query }, [webhookId = "", token = ""], files) =>
        this.#ownWebhook(webhookId, token) ? this.#post(this.webhooks.get(webhookId)!, body, files, query) : this.#followUp(token, body, files)],
      ["GET", "/webhooks/*/*/messages/*", ({ query }, [webhookId = "", token = "", id = ""]) => this.#sentBy(webhookId, token, id, query).raw],
      ["PATCH", "/webhooks/*/*/messages/*", ({ body, query }, [webhookId = "", token = "", id = ""], files) =>
        this.#ownWebhook(webhookId, token) ? this.#edit(this.#sentBy(webhookId, token, id, query), body, files, true) : this.#editReply(token, id, body, files)],
      ["DELETE", "/webhooks/*/*/messages/*", ({ query }, [webhookId = "", token = "", id = ""]) => void (this.#sentBy(webhookId, token, id, query).deleted = true)],
      ["POST", "/channels/*/webhooks", ({ body }, [id = ""]) => {
        this.#need(["ManageWebhooks"], this.#channel(id));
        checkLimits(body, WEBHOOK);
        return this.addWebhook(id, body.name);
      }],
      ["GET", "/channels/*/webhooks", (_, [id = ""]) => {
        this.#need(["ManageWebhooks"], this.#channel(id));
        return [...this.webhooks.values()].filter(({ channel_id }) => channel_id === id);
      }],
      ["GET", "/guilds/*/webhooks", () => {
        this.#need(["ManageWebhooks"]);
        return [...this.webhooks.values()];
      }],
      ["GET", "/webhooks/*", (_, [id = ""]) => this.#manageWebhook(id)],
      ["PATCH", "/webhooks/*", ({ body }, [id = ""]) => this.#changeWebhook(this.#manageWebhook(id), body)],
      ["DELETE", "/webhooks/*", (_, [id = ""]) => void this.webhooks.delete(this.#manageWebhook(id).id)],
      // Whoever has the token needs no permission.
      ["PATCH", "/webhooks/*/*", ({ body }, [id = "", token = ""]) => this.#changeWebhook(this.#withToken(id, token), body)],
      ["DELETE", "/webhooks/*/*", (_, [id = "", token = ""]) => void this.webhooks.delete(this.#withToken(id, token).id)],

      ["POST", "/channels/*/invites", ({ body }, [id = ""]) => this.#addInvite(id, body)],
      ["GET", "/channels/*/invites", (_, [id = ""]) => {
        this.#need(["ManageChannels"], this.#channel(id));
        return this.#listInvites().filter(({ channel }) => channel?.id === id);
      }],
      ["GET", "/guilds/*/invites", () => {
        this.#need(["ManageGuild"]);
        return this.#listInvites();
      }],
      ["GET", "/invites/*", ({ query }, [code = ""]) => {
        // Only those who manage the server see how often it was used.
        const { uses, max_uses, max_age, temporary, created_at, ...invite } = this.#invite(code);
        return { ...invite, ...(String(query.with_counts) === "true" && { approximate_member_count: this.members.size, approximate_presence_count: this.members.size }) };
      }],
      ["DELETE", "/invites/*", (_, [code = ""]) => {
        const invite = this.#manageInvite(code);
        this.#invites.delete(code);
        return invite;
      }],
      ["POST", "/invites/*/target-users/*", (_, [code = ""]) => void this.#manageInvite(code)],
      ["GET", "/applications/*/activity-instances/*", (_, [, id = ""]) => this.activities.get(id) ?? this.#fail("Activity Instance", 10110)],

      ["GET", "/users/@me", () => this.botUser],
      ["PATCH", "/users/@me", ({ body }) => Object.assign(this.botUser, body)],
      ["POST", "/users/@me/channels", ({ body }) => this.directChannel(body.recipient_id)],
      ["GET", "/users/*", (_, [id = ""]) => this.users.get(id) ?? this.#fail("User", 10013)],

      ["GET", "/channels/*", (_, [id = ""]) => this.#channel(id)],
      ["PATCH", "/channels/*", ({ body }, [id = ""]) => this.#changeChannel(id, body)],
      ["DELETE", "/channels/*", (_, [id = ""]) => this.#deleteChannel(id)],
      ["PUT", "/channels/*/permissions/*", ({ body }, [id = "", target = ""]) => this.#setOverwrite(id, target, body)],
      ["DELETE", "/channels/*/permissions/*", (_, [id = "", target = ""]) => this.#setOverwrite(id, target)],
      ["PUT", "/channels/*/voice-status", ({ body }, [id = ""]) => {
        this.#need(["SetVoiceChannelStatus"], this.#channel(id));
        this.voiceStatus.set(id, body.status);
      }],
      ["POST", "/channels/*/typing", (_, [id = ""]) => this.#need(["SendMessages"], this.#channel(id))],
      ["POST", "/channels/*/messages", ({ body }, [id = ""], files) => this.#send(id, body, files).raw],
      ["GET", "/channels/*/messages", ({ query }, [id = ""]) => this.#listMessages(id, query)],
      ["POST", "/channels/*/messages/bulk-delete", ({ body }, [id = ""]) => {
        this.#need(["ManageMessages"], this.#channel(id));
        checkLimits(body, BULK_DELETE);
        if (body.messages.some((messageId: string) => NOT_DELETABLE.includes(this.messages.get(messageId)?.raw.type ?? 0))) refuse(50021, "Cannot execute action on a system message", 403);
        if (body.messages.some((messageId: string) => Date.now() - Number(createdAt(messageId)) > TWO_WEEKS)) refuse(50034, "You can only bulk delete messages that are under 14 days old.");
        // Discord leaves out those that are gone already.
        for (const messageId of body.messages) {
          const message = this.messages.get(messageId);
          if (message?.raw.channel_id === id) message.deleted = true;
        }
      }],
      ["GET", "/channels/*/messages/*", (_, [id = "", messageId = ""]) => {
        this.#need(["ReadMessageHistory"], this.#channel(id));
        return this.#message(id, messageId).raw;
      }],
      ["PATCH", "/channels/*/messages/*", ({ body }, [id = "", messageId = ""], files) => this.#edit(this.#message(id, messageId), body, files)],
      ["DELETE", "/channels/*/messages/*", (_, [id = "", messageId = ""]) => {
        const message = this.#message(id, messageId);
        this.#need(message.raw.author.id === this.botUser.id ? [] : ["ManageMessages"], this.#channel(id));
        message.deleted = true;
      }],
      ["POST", "/channels/*/messages/*/crosspost", (_, [id = "", messageId = ""]) => this.#message(id, messageId).raw],
      ["PUT", "/channels/*/messages/pins/*", (_, [id = "", messageId = ""]) => this.#pin(id, messageId, true)],
      ["DELETE", "/channels/*/messages/pins/*", (_, [id = "", messageId = ""]) => this.#pin(id, messageId, false)],
      ["PUT", "/channels/*/messages/*/reactions/*/@me", (_, [id = "", messageId = "", emoji = ""]) => {
        this.#need(["ReadMessageHistory", "AddReactions"], this.#channel(id));
        this.react(id, messageId, emoji, this.botUser.id);
      }],
      ["POST", "/channels/*/messages/*/threads", ({ body }, [id = "", messageId = ""]) => this.#thread(id, body, this.#message(id, messageId).raw.id)],
      ["POST", "/channels/*/threads", ({ body }, [id = ""], files) => this.#thread(id, body, undefined, files)],
      ["PUT", "/channels/*/thread-members/*", (_, [id = ""]) => void this.#channel(id)],

      ["GET", "/guilds/*", () => this.fullGuild()],
      ["PATCH", "/guilds/*", ({ body }) => {
        this.#need(["ManageGuild"]);
        const isCommunity = (features: string[] = this.guild.features) => features.includes("COMMUNITY");
        if (isCommunity(body.features) !== isCommunity()) this.#need(["Administrator"]);
        Object.assign(this.guild, body);
        this.#client.cache.updateGuild(this.fullGuild());
        return this.fullGuild();
      }],
      ["GET", "/guilds/*/channels", () => [...this.channels.values()].filter((channel) => channel.guild_id && !isThread(channel))],
      ["POST", "/guilds/*/channels", ({ body }) => {
        this.#need(["ManageChannels"]);
        checkLimits(body, CHANNEL);
        return this.#cacheChannel(this.addChannel(this.#nameTags(body)));
      }],
      ["GET", "/guilds/*/roles/*", (_, [, id = ""]) => this.#role(id)],
      ["GET", "/guilds/*/emojis/*", (_, [, id = ""]) => this.guild.emojis.find((emoji) => emoji.id === id) ?? this.#fail("Emoji", 10014)],
      ["GET", "/guilds/*/stickers/*", (_, [, id = ""]) => this.guild.stickers?.find((sticker) => sticker.id === id) ?? this.#fail("Sticker", 10060)],
      ["GET", "/guilds/*/roles", () => [...this.roles.values()]],
      ["POST", "/guilds/*/roles", ({ body }) => {
        this.#need(["ManageRoles"]);
        checkLimits(body, ROLE);
        this.#grants(body?.permissions);
        return this.#cacheRole(this.addRole({ ...body, permissions: BigInt(body?.permissions ?? 0) }));
      }],
      ["PATCH", "/guilds/*/roles/*", ({ body }, [, id = ""]) => {
        this.#manageRole(id);
        checkLimits(body, ROLE);
        this.#grants(body.permissions);
        return this.#cacheRole(Object.assign(this.#role(id), body));
      }],
      ["DELETE", "/guilds/*/roles/*", (_, [, id = ""]) => {
        this.#manageRole(id);
        this.roles.delete(id);
        for (const member of this.members.values()) member.roles = member.roles.filter((roleId) => roleId !== id);
        this.#client.cache.removeRole(this.guild.id, id);
      }],
      ["GET", "/guilds/*/members", ({ query }) => this.#listMembers(query)],
      ["GET", "/guilds/*/members/search", ({ query }) => this.#searchMembers(query)],
      ["GET", "/guilds/*/members/*", (_, [, id = ""]) => this.#member(id)],
      ["PATCH", "/guilds/*/members/*", ({ body }, [, id = ""]) => this.#editMember(id === "@me" ? this.botUser.id : id, body)],
      ["DELETE", "/guilds/*/members/*", (_, [, id = ""]) => {
        this.#need(["KickMembers"]);
        this.#member(id);
        this.#outranks(id);
        this.removeMember(id);
      }],
      ["PUT", "/guilds/*/members/*/roles/*", (_, [, id = "", roleId = ""]) => {
        this.#manageRole(roleId);
        this.#changeMember(id, { roles: [...new Set([...this.#member(id).roles, roleId])] });
      }],
      ["DELETE", "/guilds/*/members/*/roles/*", (_, [, id = "", roleId = ""]) => {
        this.#manageRole(roleId);
        this.#changeMember(id, { roles: this.#member(id).roles.filter((other) => other !== roleId) });
      }],
      ["GET", "/guilds/*/bans", () => [...this.#bans.values()]],
      ["GET", "/guilds/*/bans/*", (_, [, id = ""]) => this.#bans.get(id) ?? this.#fail("Ban", 10026)],
      ["PUT", "/guilds/*/bans/*", ({ body, reason }, [, id = ""]) => {
        this.#need(["BanMembers"]);
        checkLimits(body, BAN);
        this.#outranks(id);
        this.#ban(id, reason);
      }],
      ["DELETE", "/guilds/*/bans/*", (_, [, id = ""]) => {
        this.#need(["BanMembers"]);
        if (!this.#bans.delete(id)) this.#fail("Ban", 10026);
      }],
      ["POST", "/guilds/*/bulk-ban", ({ body, reason }) => {
        this.#need(["BanMembers", "ManageGuild"]);
        checkLimits(body, BULK_BAN);
        const failed = body.user_ids.filter((id: string) => {
          try {
            this.#outranks(id);
            this.#ban(id, reason);
            return false;
          } catch {
            return true;
          }
        });
        if (failed.length === body.user_ids.length) refuse(500000, "Failed to ban users");
        return { banned_users: body.user_ids.filter((id: string) => !failed.includes(id)), failed_users: failed };
      }],

      ["GET", "/guilds/*/scheduled-events", () => [...this.events.values()]],
      ["POST", "/guilds/*/scheduled-events", ({ body }) => this.#addEvent(body)],
      ["GET", "/guilds/*/scheduled-events/*", (_, [, id = ""]) => this.#event(id)],
      ["PATCH", "/guilds/*/scheduled-events/*", ({ body }, [, id = ""]) => this.#editEvent(id, body)],
      ["DELETE", "/guilds/*/scheduled-events/*", (_, [, id = ""]) => {
        this.#manageEvent(id);
        this.events.delete(id);
      }],
      ["GET", "/guilds/*/scheduled-events/*/users", (_, [, id = ""]) => (this.#event(id), [])],
      ["GET", "/guilds/*/scheduled-events/*/users/counts", (_, [, id = ""]) => ({ guild_scheduled_event_count: this.#event(id).user_count, guild_scheduled_event_exception_counts: {} })],
      ["GET", "/guilds/*/scheduled-events/*/*/users", (_, [, id = ""]) => (this.#event(id), [])],
      ["POST", "/guilds/*/scheduled-events/*/exceptions", ({ body }, [, id = ""]) => this.#changeDate(id, body)],
      ["DELETE", "/guilds/*/scheduled-events/*/exceptions/*", (_, [, id = "", dateId = ""]) => {
        const event = this.#manageEvent(id);
        const changes = event.guild_scheduled_event_exceptions ?? [];
        if (!changes.some((change) => change.event_exception_id === dateId)) this.#fail("Guild Scheduled Event Exception", 10070);
        event.guild_scheduled_event_exceptions = changes.filter((change) => change.event_exception_id !== dateId);
      }],
    ] satisfies [Method, string, Route][]
  ).map(([method, path, route]) => [method, pattern(path), route]);

  readonly #applicationData: { value?: Record<string, unknown> } = {};
  get #application(): Record<string, unknown> {
    return (this.#applicationData.value ??= { id: this.botUser.id, name: "test-bot", description: "", owner: this.owner, team: null });
  }

  #publish(guildId: string, commands: Parameters<typeof checkCommand>[0][]): object[] {
    commands.forEach(checkCommand);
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
    else if (type === 12) reply.activityId = this.addActivity(this.#replyChannels.get(reply)!, [reply.userId]);
    else if (type === 9) {
      const { custom_id: id, title, components } = data as RawModal;
      checkForm(data);
      reply.form = { id, title, fields: Object.fromEntries(components.map(({ label, component }) => [component.custom_id, { ...component, label }])) };
    }
    return query.with_response ? { interaction: { response_message_id: reply.message?.raw.id } } : undefined;
  }

  #replyMessage(reply: StoredReply, body: RawMessageBody, files: SentFile[], empty = false): StoredMessage {
    const channel = reply.message?.raw.channel_id ?? this.#replyChannels.get(reply)!;
    const message = this.#create(channel, body, files, empty);
    // Discord sends answers to commands through a webhook of the app.
    Object.assign(message.raw, { webhook_id: this.botUser.id, application_id: this.botUser.id, interaction_metadata: reply.metadata });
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

  // Webhooks, invites and Activities

  addWebhook(channelId: string, name: string): RawWebhook {
    const token = `test-${this.id()}`;
    const webhook: RawWebhook = { id: this.id(), type: 1, guild_id: this.guild.id, channel_id: channelId, user: this.botUser, name, avatar: null, token, application_id: this.botUser.id };
    this.webhooks.set(webhook.id, webhook);
    webhookOwners.set(`${webhook.id}/${token}`, this);
    return webhook;
  }

  /** The others are the bot's own answers to commands. */
  #ownWebhook(id: string, token: string): boolean {
    return id !== this.botUser.id && this.#withToken(id, token) !== undefined;
  }

  #withToken(id: string, token: string): RawWebhook {
    const webhook = this.webhooks.get(id) ?? this.#fail("Webhook", 10015);
    if (webhook.token !== token) refuse(50027, "Invalid Webhook Token", 401);
    return webhook;
  }

  #manageWebhook(id: string): RawWebhook {
    const webhook = this.webhooks.get(id) ?? this.#fail("Webhook", 10015);
    this.#need(["ManageWebhooks"], this.#channel(webhook.channel_id!));
    return webhook;
  }

  #changeWebhook(webhook: RawWebhook, body: Partial<RawWebhook>): RawWebhook {
    checkLimits(body, WEBHOOK);
    if (body.channel_id) this.#need(["ManageWebhooks"], this.#channel(body.channel_id));
    return Object.assign(webhook, body);
  }

  #post(webhook: RawWebhook, body: RawMessageBody & { username?: string; thread_name?: string }, files: SentFile[], { thread_id: threadId }: TestRequest["query"]): RawMessage {
    const { username, thread_name: title } = body;
    checkLimits(body, { username: [1, 80], thread_name: [1, 100] });
    const parent = this.#channel(webhook.channel_id!);
    const isForum = FORUM_TYPES.includes(parent.type);
    if (isForum && !title && !threadId) refuse(220001, "Webhooks posted to forum channels must have a thread_name or thread_id");
    if (title && !isForum) refuse(220003, "Webhooks can only create threads in forum channels");
    checkMessage(body, files, true);
    let channelId = parent.id;
    if (threadId) {
      const thread = this.#channel(String(threadId));
      if (thread.parent_id !== parent.id) this.#fail("Channel", 10003);
      channelId = thread.id;
    }
    const id = this.id();
    if (title) channelId = this.#cacheChannel(this.addChannel({ id, name: title, type: 11, parent_id: parent.id, owner_id: webhook.id, thread_metadata: { archived: false, auto_archive_duration: 1440, archive_timestamp: new Date().toISOString(), locked: false } })).id;
    const { raw } = this.#create(channelId, body, files, false, id);
    raw.author = { id: webhook.id, username: username ?? webhook.name ?? "", discriminator: "0000", global_name: null, avatar: webhook.avatar, bot: true };
    raw.webhook_id = webhook.id;
    return raw;
  }

  /** A message of a webhook, or an answer of the bot. Those in threads are only found with the ID of the thread. */
  #sentBy(webhookId: string, token: string, id: string, { thread_id: threadId }: TestRequest["query"]): StoredMessage {
    if (!this.#ownWebhook(webhookId, token)) return this.#webhookMessage(token, id);
    const message = this.messages.get(id);
    const channelId = threadId ? String(threadId) : this.webhooks.get(webhookId)!.channel_id;
    return message && !message.deleted && message.raw.webhook_id === webhookId && message.raw.channel_id === channelId ? message : this.#fail("Message", 10008);
  }

  #addInvite(channelId: string, body: { max_age?: number; max_uses?: number; temporary?: boolean; unique?: boolean; target_type?: number; target_user_id?: string; target_application_id?: string }): RawInvite {
    const { id, type, name = null } = this.#channel(channelId);
    this.#need(["CreateInstantInvite"], this.#channel(channelId));
    checkLimits(body, INVITE);
    const { max_age = 86_400, max_uses = 0, temporary = false, target_type, target_user_id: userId, target_application_id: appId } = body;
    const same = this.#listInvites().find((one) => one.channel?.id === id && one.max_age === max_age && one.max_uses === max_uses && one.temporary === temporary && one.target_type === target_type);
    if (same && !body.unique && target_type === undefined) return same;
    const now = Date.now();
    const invite: RawInvite = {
      code: `test${this.id().slice(-8)}`,
      guild: { id: this.guild.id, name: this.guild.name, icon: this.guild.icon },
      channel: { id, type, name },
      inviter: this.botUser,
      ...(target_type !== undefined && { target_type }),
      ...(userId && { target_user: this.users.get(userId) ?? this.#fail("User", 10013) }),
      ...(appId && { target_application: { id: appId } }),
      uses: 0,
      max_uses,
      max_age,
      temporary,
      created_at: new Date(now).toISOString(),
      expires_at: max_age ? new Date(now + max_age * 1000).toISOString() : null,
    };
    this.#invites.set(invite.code, invite);
    return invite;
  }

  /** Without those that have run out. */
  #listInvites(): RawInvite[] {
    return [...this.#invites.values()].filter(({ expires_at: end, channel }) => (!end || Date.parse(end) > Date.now()) && this.channels.has(channel!.id));
  }

  #invite(code: string): RawInvite {
    return this.#listInvites().find((invite) => invite.code === code) ?? this.#fail("Invite", 10006);
  }

  #manageInvite(code: string): RawInvite {
    const invite = this.#invite(code);
    // One of these is enough.
    if (!(this.permissionsOf(this.botUser.id) & Permissions.ManageGuild)) this.#need(["ManageChannels"], this.#channel(invite.channel!.id));
    return invite;
  }

  /** Returns the ID of this one, and not of the app. */
  addActivity(channelId: string, users: string[]): string {
    const { guild_id } = this.#channel(channelId);
    const id = `i-${this.id()}-${guild_id ? "gc" : "pc"}-${channelId}`;
    const location = { id: `${guild_id ? "gc" : "pc"}-${channelId}`, kind: guild_id ? "gc" : "pc", channel_id: channelId, guild_id: guild_id ?? null };
    this.activities.set(id, { application_id: this.botUser.id, instance_id: id, launch_id: this.id(), location, users });
    return id;
  }

  // Messages and channels

  #create(channelId: string, body: RawMessageBody, files: SentFile[], empty = false, id = this.id()): StoredMessage {
    if (!empty) checkMessage(body, files, true);
    const { content, embeds, components, flags = 0, message_reference: reference, poll, shared_client_theme: theme } = body;
    const replied = reference && this.messages.get(reference.message_id);
    return this.addMessage(
      {
        id,
        channel_id: channelId,
        author: this.botUser,
        content: content ?? "",
        embeds: embeds ?? [],
        components: components ?? [],
        flags,
        attachments: files.map((file, i) => {
          const { duration_secs, waveform } = (flags & VOICE && body.attachments?.[i]) || {};
          return { ...this.attachment(file, (flags & EPHEMERAL) !== 0), duration_secs, waveform };
        }),
        ...(theme && { shared_client_theme: theme }),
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
    const voice = ((body.flags ?? 0) & VOICE) !== 0;
    this.#need([isThread(channel) ? "SendMessagesInThreads" : "SendMessages", ...(voice ? ["SendVoiceMessages" as const] : files.length ? ["AttachFiles" as const] : []), ...(body.poll ? ["SendPolls" as const] : [])], channel);
    if (FORUM_TYPES.includes(channel.type)) refuse(50008, "Cannot send messages in a non-text channel");
    // A forwarded message has no content of its own.
    const { type, message_id: repliedTo, fail_if_not_exists: strict = true } = (body.message_reference ?? {}) as { type?: number; message_id?: string; fail_if_not_exists?: boolean };
    const forwarded = type === 1;
    if (repliedTo && !forwarded && strict) {
      this.#need(["ReadMessageHistory"], channel);
      const replied = this.messages.get(repliedTo);
      if (!replied || replied.deleted || replied.raw.channel_id !== channelId) invalid("message_reference", "Unknown message");
    }
    const message = this.#create(channelId, body, files, forwarded);
    channel.last_message_id = message.raw.id;
    return message;
  }

  #edit(message: StoredMessage, body: RawMessageBody, files: SentFile[], byWebhook = false): RawMessage {
    const { raw } = message;
    if (raw.author.id !== this.botUser.id && !byWebhook) {
      const onlyPreviews = Object.keys(body).join() === "flags" && !((body.flags! ^ (raw.flags ?? 0)) & ~NO_PREVIEWS);
      if (!onlyPreviews) refuse(50005, "Cannot edit a message authored by another user", 403);
      this.#need(["ManageMessages"], this.#channel(raw.channel_id));
      raw.flags = body.flags;
      return raw;
    }
    checkMessage(body, files, false, body.flags ?? raw.flags);
    if (body.content !== undefined) raw.content = body.content ?? "";
    if (body.embeds !== undefined) raw.embeds = body.embeds ?? [];
    if (body.components !== undefined) raw.components = body.components;
    if (body.flags !== undefined) raw.flags = body.flags | ((raw.flags ?? 0) & EPHEMERAL);
    if (body.attachments !== undefined) {
      const kept = body.attachments.filter(({ filename }) => filename === undefined).map(({ id }) => raw.attachments.findIndex((attachment) => attachment.id === id));
      if (kept.includes(-1)) invalid("attachments", "Unknown attachment");
      const old = message.files;
      message.files = [...kept.flatMap((i) => old[i] ?? []), ...files];
      raw.attachments = [...kept.map((i) => raw.attachments[i]!), ...files.map((file) => this.attachment(file))];
    }
    raw.edited_timestamp = new Date().toISOString();
    return raw;
  }

  /** The link holds the file itself, so that a bot can download it without the internet. */
  attachment({ name, data, description, spoiler }: SentFile, ephemeral = false): RawMessage["attachments"][number] {
    const bytes = data instanceof Blob ? undefined : Buffer.from(data as Uint8Array);
    const url = `data:application/octet-stream;base64,${bytes?.toString("base64") ?? ""}`;
    return { id: this.id(), filename: name, ...(description !== undefined && { description }), ...(spoiler && { flags: SPOILER }), size: data instanceof Blob ? data.size : bytes!.length, url, proxy_url: url, ephemeral };
  }

  #message(channelId: string, id: string): StoredMessage {
    this.#channel(channelId);
    const message = this.messages.get(id);
    return message && !message.deleted && message.raw.channel_id === channelId ? message : this.#fail("Message", 10008);
  }

  react(channelId: string, id: string, emoji: string, userId: string, isSuper = false): StoredMessage {
    const message = this.#message(channelId, id);
    const { id: emojiId = null, name = null } = emojiBody(emoji)!;
    const all = (message.raw.reactions ??= []);
    let reaction = all.find((one) => sameEmoji(emojiName(one.emoji), emoji));
    if (!reaction) all.push((reaction = { count: 0, count_details: { burst: 0, normal: 0 }, me: false, me_burst: false, emoji: { id: emojiId, name }, burst_colors: [] }));
    const users = (message.reacted ??= new Set());
    const key = `${emojiId ?? name} ${userId}`;
    if (users.has(key)) return message;
    users.add(key);
    reaction.count++;
    reaction.count_details[isSuper ? "burst" : "normal"]++;
    if (userId === this.botUser.id) reaction.me = true;
    return message;
  }

  /** What the text mentions. Whether it notified them does not matter for that, except for @everyone. */
  #mentionsIn(content = ""): Pick<RawMessage, "mentions" | "mention_roles"> {
    const ids = (from: RegExp) => [...new Set([...content.matchAll(from)].map(([, id]) => id!))];
    return {
      mentions: ids(/<@!?(\d+)>/g).flatMap((id) => {
        const { user: _, ...member } = this.members.get(id) ?? {};
        const user = this.users.get(id);
        return user ? [{ ...user, ...("roles" in member && { member }) } as RawMessage["mentions"][number]] : [];
      }),
      mention_roles: ids(/<@&(\d+)>/g).filter((id) => this.roles.has(id)),
    };
  }

  #pin(channelId: string, id: string, pinned: boolean): void {
    this.#need(["PinMessages"], this.#channel(channelId));
    const { raw } = this.#message(channelId, id);
    if (pinned && !raw.pinned) {
      const { guild_id } = this.#channel(channelId);
      this.addMessage({ channel_id: channelId, author: this.botUser, type: PIN_NOTICE, message_reference: { type: 0, channel_id: channelId, message_id: id, ...(guild_id && { guild_id }) } });
    }
    raw.pinned = pinned;
  }

  #listMessages(channelId: string, { limit = 50, before, after }: TestRequest["query"]): RawMessage[] {
    const channel = this.#channel(channelId);
    if (Number(limit) < 1 || Number(limit) > 100) invalid("limit", "Value should be from 1 to 100.");
    this.#need([], channel);
    if (channel.guild_id && !(this.permissionsOf(this.botUser.id, channel) & Permissions.ReadMessageHistory)) return [];
    return [...this.messages.values()]
      .filter(({ deleted, raw }) => !deleted && raw.channel_id === channelId && !((raw.flags ?? 0) & EPHEMERAL))
      .map(({ raw }) => raw)
      .filter(({ id }) => (!before || BigInt(id) < BigInt(String(before))) && (!after || BigInt(id) > BigInt(String(after))))
      .sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1))
      // After an ID come the ones right after it, and otherwise the newest.
      .slice(...(after ? [0, Number(limit)] : [-Number(limit)]))
      // The profiles are only in events.
      .map((raw) => ({ ...raw, mentions: raw.mentions.map(({ member: _, ...user }) => user) }))
      .reverse();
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

  /** People may change the threads that they started. */
  #manageChannel(id: string, own = false): RawChannel {
    const channel = this.#channel(id);
    const isOwn = own && isThread(channel) && channel.owner_id === this.botUser.id;
    this.#need(isOwn ? [] : [isThread(channel) ? "ManageThreads" : "ManageChannels"], channel);
    return channel;
  }

  /** New tags of a forum get an ID. */
  #nameTags<T extends { available_tags?: { id?: string }[] }>(body: T): T {
    return body.available_tags ? { ...body, available_tags: body.available_tags.map((tag) => ({ ...tag, id: tag.id ?? this.id() })) } : body;
  }

  #changeChannel(id: string, { archived, locked, auto_archive_duration, invitable, ...body }: any): RawChannel {
    checkLimits(body, CHANNEL);
    const channel = Object.assign(this.#manageChannel(id, !locked), this.#nameTags(body));
    if (channel.thread_metadata) Object.assign(channel.thread_metadata, copy({ archived, locked, auto_archive_duration, invitable }));
    return channel.guild_id ? this.#cacheChannel(channel) : channel;
  }

  /** Without a body, it is removed. */
  #setOverwrite(channelId: string, id: string, body?: { type: number; allow?: string; deny?: string }): void {
    const channel = this.#channel(channelId);
    if (!channel.guild_id || isThread(channel)) refuse(50024, "Cannot execute action on this channel type");
    this.#need(["ManageRoles"], channel);
    const others = (channel.permission_overwrites ?? []).filter((overwrite) => overwrite.id !== id);
    if (body) {
      const { type, allow = "0", deny = "0" } = body;
      if (type === 0 ? !this.roles.has(id) : !this.members.has(id)) invalid("id", "Unknown overwrite");
      const old = channel.permission_overwrites?.find((overwrite) => overwrite.id === id);
      const changed = (BigInt(allow) ^ BigInt(old?.allow ?? 0)) | (BigInt(deny) ^ BigInt(old?.deny ?? 0));
      const own = this.members.get(this.botUser.id)!;
      const free = channel.permission_overwrites?.some((overwrite) => [own.user.id, ...own.roles].includes(overwrite.id) && BigInt(overwrite.allow) & Permissions.ManageRoles);
      if (!free && changed & ~this.permissionsOf(this.botUser.id)) refuse(50013, "Missing Permissions (the bot can only give and take permissions that it has)", 403);
      others.push({ id, type, allow, deny });
    }
    channel.permission_overwrites = others;
    this.#cacheChannel(channel);
  }

  #deleteChannel(id: string): RawChannel {
    const channel = this.#manageChannel(id);
    this.channels.delete(id);
    this.#client.cache.removeChannel(id, channel.guild_id);
    return channel;
  }

  #thread(parentId: string, body: { name: string; type?: number; message?: RawMessageBody; auto_archive_duration?: number; rate_limit_per_user?: number; invitable?: boolean }, messageId?: string, files: SentFile[] = []): RawChannel {
    const { name, type = 11, message } = body;
    const id = messageId ?? this.id();
    const parent = this.#channel(parentId);
    const isForum = FORUM_TYPES.includes(parent.type);
    this.#need([isForum ? "SendMessages" : type === 12 ? "CreatePrivateThreads" : "CreatePublicThreads"], parent);
    checkLimits(body, CHANNEL);
    if (isForum && !message) invalid("message", "This field is required");
    if (message) checkMessage(message, files, true);
    const metadata = {
      archived: false,
      auto_archive_duration: body.auto_archive_duration ?? 1440,
      archive_timestamp: new Date().toISOString(),
      locked: false,
      ...(type === 12 && { invitable: body.invitable ?? true }),
    };
    const thread = this.addChannel({ rate_limit_per_user: body.rate_limit_per_user ?? parent.default_thread_rate_limit_per_user ?? 0, id, name, type, parent_id: parentId, owner_id: this.botUser.id, thread_metadata: metadata, member_count: 1, message_count: 0 });
    // Discord gives the first message the ID of its post.
    if (message) this.#create(id, message, files, false, id);
    else if (!messageId && type !== 12) {
      this.addMessage({ id, channel_id: parentId, author: this.botUser, content: name, type: THREAD_NOTICE, message_reference: { type: 0, channel_id: id, guild_id: this.guild.id } });
    }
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

  /** Nobody can give a role what they do not have themselves. */
  #grants(permissions: string | undefined): void {
    if (BigInt(permissions ?? 0) & ~this.permissionsOf(this.botUser.id)) refuse(50013, "Missing Permissions (the bot cannot give permissions that it does not have)", 403);
  }

  #editMember(id: string, body: Partial<RawMember> & { channel_id?: string | null }): RawMember {
    const member = this.#member(id);
    const isMe = id === this.botUser.id;
    checkLimits(body, MEMBER);
    checkTimeout(body.communication_disabled_until);
    if (body.nick !== undefined) this.#need([isMe ? "ChangeNickname" : "ManageNicknames"]);
    if (body.communication_disabled_until !== undefined) {
      this.#need(["ModerateMembers"]);
      if (body.communication_disabled_until && this.permissionsOf(id) & Permissions.Administrator) refuse(50013, "Missing Permissions (administrators cannot be timed out)", 403);
    }
    // One of these is enough.
    if (body.flags !== undefined && !(this.permissionsOf(this.botUser.id) & Permissions.ManageGuild)) this.#need(["ManageRoles"]);
    if (body.mute !== undefined) this.#need(["MuteMembers"]);
    if (body.deaf !== undefined) this.#need(["DeafenMembers"]);
    if (body.channel_id !== undefined) this.#need(["MoveMembers"]);
    if (body.roles) {
      this.#need(["ManageRoles"]);
      const { roles } = body;
      const changed = [...roles.filter((roleId) => !member.roles.includes(roleId)), ...member.roles.filter((roleId) => !roles.includes(roleId))];
      for (const roleId of changed) this.#manageRole(roleId);
    }
    if (body.nick !== undefined || body.communication_disabled_until !== undefined) this.#outranks(id);
    return this.#changeMember(id, body);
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

  // Events

  #event(id: string): RawScheduledEvent {
    return this.events.get(id) ?? this.#fail("Guild Scheduled Event", 10070);
  }

  #manageEvent(id: string): RawScheduledEvent {
    const event = this.#event(id);
    // Those who made an event may change it without the permission for all events.
    const may = this.permissionsOf(this.botUser.id);
    if (event.creator_id !== this.botUser.id || !(may & Permissions.CreateEvents)) this.#need(["ManageEvents"]);
    return event;
  }

  #addEvent(body: Partial<RawScheduledEvent>): RawScheduledEvent {
    if (!(this.permissionsOf(this.botUser.id) & Permissions.ManageEvents)) this.#need(["CreateEvents"]);
    const event: RawScheduledEvent = {
      id: this.id(),
      guild_id: this.guild.id,
      channel_id: null,
      creator_id: this.botUser.id,
      name: "",
      scheduled_start_time: "",
      scheduled_end_time: null,
      status: 1,
      entity_type: 3,
      entity_id: null,
      entity_metadata: null,
      user_count: 0,
      ...body,
    };
    this.#checkEvent(event, body);
    this.events.set(event.id, event);
    return event;
  }

  #editEvent(id: string, body: Partial<RawScheduledEvent>): RawScheduledEvent {
    const current = this.#manageEvent(id);
    const event = { ...current, ...body };
    this.#checkEvent(event, body);
    return Object.assign(current, event);
  }

  #checkEvent(event: RawScheduledEvent, body: Partial<RawScheduledEvent>): void {
    checkLimits(event, EVENT);
    if (event.entity_type === 3 && (!event.scheduled_end_time || !event.entity_metadata?.location)) invalid(event.scheduled_end_time ? "entity_metadata.location" : "scheduled_end_time", "This field is required");
    if (body.scheduled_start_time && Date.parse(body.scheduled_start_time) < Date.now()) invalid("scheduled_start_time", "Cannot schedule event in the past.");
    if (event.scheduled_end_time && Date.parse(event.scheduled_end_time) <= Date.parse(event.scheduled_start_time)) invalid("scheduled_end_time", "Cannot schedule event to end before its start time.");
    if (!event.recurrence_rule) return;
    // Repeating events only have whole seconds.
    event.scheduled_start_time = wholeSecond(new Date(event.scheduled_start_time)).toISOString();
    event.recurrence_rule = { ...event.recurrence_rule, start: wholeSecond(new Date(event.recurrence_rule.start)).toISOString() };
  }

  #changeDate(id: string, body: Partial<RawEventDate> & { original_scheduled_start_time: string }): RawEventDate {
    const event = this.#manageEvent(id);
    const rule = event.recurrence_rule;
    if (!rule) invalid("recurrence_rule", "The event does not repeat.");
    // As on Discord, a time between two dates means the next one, also if it is only a part of a second late.
    const [date] = datesOf(rule, Date.parse(body.original_scheduled_start_time), 1);
    if (!date) invalid("original_scheduled_start_time", "There is no such date.");
    let previous = date.getTime() - DAY;
    while (previous >= Date.parse(rule.start) && !isOnRule(rule, new Date(previous))) previous -= DAY;
    if (body.scheduled_start_time && previous >= Date.parse(rule.start) && Date.parse(body.scheduled_start_time) < previous) {
      invalid("scheduled_start_time", "You cannot set a start time before the previous recurrence's start time.");
    }
    const length = event.scheduled_end_time ? Date.parse(event.scheduled_end_time) - Date.parse(event.scheduled_start_time) : HOUR;
    const start = body.scheduled_start_time ?? null;
    const change: RawEventDate = {
      event_id: id,
      event_exception_id: idAt(date),
      scheduled_start_time: start,
      scheduled_end_time: body.scheduled_end_time ?? (start && new Date(Date.parse(start) + length).toISOString()),
      is_canceled: body.is_canceled ?? false,
    };
    const others = (event.guild_scheduled_event_exceptions ?? []).filter((other) => other.event_exception_id !== change.event_exception_id);
    event.guild_scheduled_event_exceptions = [...others, change];
    return change;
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

/** "*" stands for one part of a path. */
export function pattern(path: string): RegExp {
  if (!path.startsWith("/")) throw new AypaError(`API paths must start with "/", got "${path}"`);
  const parts = path.split("/").map((part) => (part === "*" ? "([^/]+)" : part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  return new RegExp(`^${parts.join("/")}$`);
}

async function sentFile(file: FileUpload | LocalFile): Promise<SentFile> {
  if (!("path" in file)) return file;
  const { path, ...details } = file;
  try {
    return { ...details, name: fileName(file), data: await readFile(path) };
  } catch (cause) {
    throw new AypaError(`Cannot read the file "${path}"`, { cause });
  }
}

/** What arrives after something was sent as JSON. */
export function copy<T>(value: T): T {
  return value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T);
}

function isThread({ type }: RawChannel): boolean {
  return type >= 10 && type <= 12;
}
