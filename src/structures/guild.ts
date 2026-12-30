import type { Client } from "../client.js";
import { AypaError, DiscordAPIError } from "../errors.js";
import type { GuildShard } from "../gateway/shards.js";
import { segment } from "../rest/route.js";
import type { Locale } from "../commands/registry.js";
import type {
  RawAuditLog,
  RawAutoModRule,
  RawChannel,
  RawEmoji,
  RawGuild,
  RawGuildTemplate,
  RawIntegration,
  RawInvite,
  RawJoinRequest,
  RawMember,
  RawOnboarding,
  RawRole,
  RawScheduledEvent,
  RawSound,
  RawSticker,
  RawUser,
  RawVoiceRegion,
  RawVoiceState,
  RawWelcomeScreen,
  RawWebhook,
} from "../types/index.js";
import { AuditLogActions, AuditLogEntry, type FetchAuditLogOptions } from "./audit-log.js";
import { AutoModRule, autoModRuleBody, type AutoModRuleOptions } from "./auto-mod.js";
import { Channel, channelBody, type CreateChannelOptions } from "./channel.js";
import { Emoji, emojiCreateBody, type EmojiOptions } from "./emoji.js";
import { iconOf, readRegion, type VoiceRegion, type WidgetSettings } from "./guild-preview.js";
import { imageData } from "./image.js";
import { type Integration, readIntegration } from "./integration.js";
import { type FetchJoinRequestsOptions, JoinRequest, joinRequestsQuery } from "./join-request.js";
import { Invite, type VanityInvite } from "./invite.js";
import { banBody, type BanOptions, banUser, Member } from "./member.js";
import { Message } from "./message.js";
import type { Presence } from "./presence.js";
import { Role, roleBody, type RoleOptions } from "./role.js";
import { ScheduledEvent, scheduledEventBody, type ScheduledEventOptions } from "./scheduled-event.js";
import { search, type SearchMessagesOptions, searchQuery } from "./search.js";
import { createdAt } from "./snowflake.js";
import { Sound, soundBody, type SoundOptions } from "./sound.js";
import { Sticker, stickerForm, type StickerOptions } from "./sticker.js";
import { Template, type TemplateOptions } from "./template.js";
import { User } from "./user.js";
import { VoiceState } from "./voice.js";
import {
  type EditOnboardingOptions,
  type EditWelcomeScreenOptions,
  type Onboarding,
  onboardingBody,
  readOnboarding,
  readWelcomeScreen,
  type WelcomeScreen,
  welcomeScreenBody,
} from "./welcome.js";
import { Webhook } from "./webhook.js";

/** The most members Discord returns at once. */
const MEMBER_PAGE = 1000;
/** The most users Discord bans at once. */
const BAN_BATCH = 200;
/** Discord's error code for when none of the users could be banned. */
const NOBODY_BANNED = 500000;
/** Discord's error code for a server that never set up its welcome screen. */
const NO_WELCOME_SCREEN = 10069;
const COMMUNITY = "COMMUNITY";

/** From Discord's least to its most strict setting. */
const VERIFICATION_LEVELS = ["none", "low", "medium", "high", "highest"] as const;
const MEDIA_FILTERS = ["off", "membersWithoutRoles", "everyone"] as const;
const NOTIFICATIONS = ["all", "mentions"] as const;
/** The bits that turn each of these off. */
const SYSTEM_MESSAGES = { joins: 1, boosts: 2, tips: 4, waveButtons: 8, subscriptions: 16, subscriptionButtons: 32 } as const;
/** The longest Discord pauses invites or direct messages. */
const MAX_PAUSE_HOURS = 24;

/** What people need before they can write: "low" an email address, "medium" an account older than 5 minutes, "high" 10 minutes in the server, "highest" a phone number. */
export type VerificationLevel = (typeof VERIFICATION_LEVELS)[number];

/** Whose images and videos Discord scans for explicit content. */
export type MediaFilter = (typeof MEDIA_FILTERS)[number];

/** What members get notifications for, unless they change it: all messages, or only mentions. */
export type GuildNotifications = (typeof NOTIFICATIONS)[number];

/** Which messages Discord writes by itself in the `systemChannelId`. */
export interface SystemMessages {
  /** When someone joins. */
  joins: boolean;
  /** When someone boosts the server. */
  boosts: boolean;
  /** Tips for setting up the server. */
  tips: boolean;
  /** The button below messages about new members, to wave to them. */
  waveButtons: boolean;
  /** When someone buys or renews a role. */
  subscriptions: boolean;
  /** The button below messages about bought roles. */
  subscriptionButtons: boolean;
}

export interface PauseOptions {
  /** How many hours nobody can join with an invite, up to 24. 0 ends the pause. */
  invites?: number;
  /** How many hours members who are not friends cannot send each other direct messages, up to 24. 0 ends the pause. */
  directMessages?: number;
}

export interface InactiveMemberOptions {
  /** Who was not online for this many days, from 1 to 30. */
  days: number;
  /** Discord skips members who have a role. Those who only have some of these roles are included. */
  roleIds?: readonly string[];
}

export interface EditBotProfileOptions {
  /** The bot's name in this server. Null removes it. */
  nickname?: string | null;
  /** A PNG, JPEG, GIF or WebP image. Null shows the bot's normal one. */
  avatar?: Uint8Array | null;
  /** A PNG, JPEG, GIF or WebP image. Null shows the bot's normal one. */
  banner?: Uint8Array | null;
  /** The text on the bot's profile. */
  bio?: string | null;
  /** Shown in the server's audit log. */
  reason?: string;
}

export interface EditGuildOptions {
  /** The name of the server. */
  name?: string;
  /** The description of the server. */
  description?: string | null;
  /** Where Discord posts join and boost messages. Null turns them off. */
  systemChannelId?: string | null;
  /** Which of these messages Discord posts there: `{ boosts: false }`. What you leave out stays as it is. */
  systemMessages?: Partial<SystemMessages>;
  /** A PNG, JPEG or GIF image. Null removes it. */
  icon?: Uint8Array | null;
  /** Shown above the channels. A PNG, JPEG or GIF image. Needs a server with enough boosts. */
  banner?: Uint8Array | null;
  /** Shown behind invites. A PNG or JPEG image. Needs a server with enough boosts. */
  inviteBackground?: Uint8Array | null;
  /** What new members need before they can write. */
  verificationLevel?: VerificationLevel;
  /** Whose images and videos Discord scans for explicit content. */
  mediaFilter?: MediaFilter;
  /** What members get notifications for, unless they change it. */
  notifications?: GuildNotifications;
  /** The voice channel for people who are away. Null for none. */
  afkChannelId?: string | null;
  /** After how many minutes people count as away. */
  afkMinutes?: 1 | 5 | 15 | 30 | 60;
  /** Community servers only. */
  rulesChannelId?: string | null;
  /** Community servers only: where moderators get news from Discord. */
  updatesChannelId?: string | null;
  /** Community servers only: where moderators get warnings about raids. */
  alertsChannelId?: string | null;
  /** Community servers only: the main language. */
  locale?: Locale;
  /** Shows everyone how many boosts are missing for the next level. */
  boostBar?: boolean;
  /**
   * Turns Community on or off. Needs the `Administrator` permission. Discord only turns it on for servers with a
   * `rulesChannelId` and an `updatesChannelId`, which can be in the same call.
   */
  community?: boolean;
  /** Shown in the server's audit log. */
  reason?: string;
}

/** What Discord answers if someone is not banned. */
const UNKNOWN_BAN = 10026;
/** How many seconds Discord can take to answer over the connection. */
const ANSWER_TIME = 10;

/** What a voice channel shows besides who is in it. */
export interface VoiceInfo {
  /** The text below the name of the channel. */
  status: string | null;
  /** Since when people are in it. Null if it is empty. */
  startedAt: Date | null;
}

/** A server's data without its roles, which are in `guild.roles`. */
export type RawGuildInfo = Omit<RawGuild, "roles">;

/** A Discord server. */
export class Guild {
  readonly #client: Client;
  /** What Discord sent, without roles, channels and members. */
  readonly raw: RawGuildInfo;
  /** Every role by ID, including @everyone, which has the same ID as the server. */
  readonly roles: ReadonlyMap<string, Role>;
  /** Channels and active threads by ID. Empty for servers from `client.fetchGuild()`. */
  readonly channels: ReadonlyMap<string, Channel>;
  /** Only kept up to date with the `guildMembers` intent. Approximate from `client.fetchGuild()`. */
  readonly memberCount: number;
  /** Who is in a voice channel, by user ID. Needs the `guildVoiceStates` intent. Empty for servers from `client.fetchGuild()`. */
  readonly voiceStates: ReadonlyMap<string, VoiceState>;

  constructor(
    client: Client,
    raw: RawGuild,
    channels: ReadonlyMap<string, Channel> = new Map(),
    memberCount = 0,
    voiceStates: ReadonlyMap<string, VoiceState> = new Map(),
  ) {
    this.#client = client;
    const { roles, ...info } = raw;
    this.raw = info;
    this.roles = new Map(roles.map((role) => [role.id, new Role(client, raw.id, role)]));
    this.channels = channels;
    this.memberCount = memberCount;
    this.voiceStates = voiceStates;
  }

  /**
   * The members the bot remembers, by user ID. Discord only sends all of them for small servers, so call
   * `loadMembers()` first if you need everyone. Empty without `cache: { members: true }`.
   */
  get members(): ReadonlyMap<string, Member> {
    return this.#client.cache.membersOf(this.id);
  }

  /**
   * The bot itself in this server, to see its roles and what it may do: `guild.me?.can("BanMembers")`. Always up to
   * date, and it needs no intent. Null if the server is not cached.
   */
  get me(): Member | null {
    return this.#client.cache.me(this.id) ?? null;
  }

  /**
   * A member that the bot remembers, also from your `cache.store`. They can be out of date if they changed
   * while the bot was offline. Undefined if nobody knows them: `fetchMember()` asks Discord.
   */
  findMember(id: string): Promise<Member | undefined> {
    return this.#client.cache.findMember(this.id, id);
  }

  /** Everyone who is online, by user ID. Empty without `cache: { presences: true }`. */
  get presences(): ReadonlyMap<string, Presence> {
    return this.#client.cache.presencesOf(this.id);
  }

  /** The connection that this server belongs to, to see how it is doing and to send something over it. */
  get shard(): GuildShard {
    return this.#client.shardOf(this.id);
  }

  /** The ID of the server. */
  get id(): string {
    return this.raw.id;
  }

  /** The name of the server. */
  get name(): string {
    return this.raw.name;
  }

  /** The ID of the owner. */
  get ownerId(): string {
    return this.raw.owner_id;
  }

  /** Where Discord announces new members and boosts. */
  get systemChannelId(): string | null {
    return this.raw.system_channel_id;
  }

  /** Which messages Discord writes there by itself. */
  get systemMessages(): SystemMessages {
    const off = this.raw.system_channel_flags;
    return Object.fromEntries(Object.entries(SYSTEM_MESSAGES).map(([name, bit]) => [name, !(off & bit)])) as unknown as SystemMessages;
  }

  /** Where moderators of a Community server get news from Discord. */
  get updatesChannelId(): string | null {
    return this.raw.public_updates_channel_id;
  }

  /** Where moderators of a Community server get warnings about raids. */
  get alertsChannelId(): string | null {
    return this.raw.safety_alerts_channel_id;
  }

  /** Where a Community server has its rules. */
  get rulesChannelId(): string | null {
    return this.raw.rules_channel_id;
  }

  /** The voice channel for people who are away. */
  get afkChannelId(): string | null {
    return this.raw.afk_channel_id;
  }

  /** After how many minutes people count as away. */
  get afkMinutes(): number {
    return this.raw.afk_timeout / 60;
  }

  /** The description of the server. */
  get description(): string | null {
    return this.raw.description;
  }

  /** Null if the server has no icon. */
  get iconURL(): string | null {
    const { id, icon } = this.raw;
    return iconOf(id, icon);
  }

  /** Null if the server has no banner. */
  get bannerURL(): string | null {
    const { id, banner } = this.raw;
    return banner && `https://cdn.discordapp.com/banners/${id}/${banner}.${banner.startsWith("a_") ? "gif" : "png"}`;
  }

  /** The picture behind invites. Null if there is none. */
  get inviteBackgroundURL(): string | null {
    const { id, splash } = this.raw;
    return splash && `https://cdn.discordapp.com/splashes/${id}/${splash}.png`;
  }

  /** From 0 to 3. Higher levels allow better sound, larger files and more emojis. */
  get boostLevel(): number {
    return this.raw.premium_tier;
  }

  /** How many boosts the server has. */
  get boostCount(): number {
    return this.raw.premium_subscription_count ?? 0;
  }

  /** What Discord turned on for this server, with [Discord's names](https://docs.discord.com/developers/resources/guild#guild-object-guild-features), such as "ANIMATED_ICON". */
  get features(): string[] {
    return this.raw.features;
  }

  /** Whether it is a Community server, which has a welcome screen, onboarding and stage channels. */
  get community(): boolean {
    return this.features.includes(COMMUNITY);
  }

  /** The server's own invite code, as in `discord.gg/code`. Null if it has none. `fetchVanityInvite()` tells how often it was used. */
  get vanityCode(): string | null {
    return this.raw.vanity_url_code;
  }

  /** The main language of the server, such as "en-US". Only Community servers can change it. */
  get locale(): string {
    return this.raw.preferred_locale;
  }

  /** When it was made. */
  get createdAt(): Date {
    return createdAt(this.id);
  }

  /** What new members need before they can write. */
  get verificationLevel(): VerificationLevel {
    return VERIFICATION_LEVELS[this.raw.verification_level] ?? "highest";
  }

  /** Whose images and videos Discord scans for explicit content. */
  get mediaFilter(): MediaFilter {
    return MEDIA_FILTERS[this.raw.explicit_content_filter] ?? "everyone";
  }

  /** What members get notifications for, unless they change it. */
  get notifications(): GuildNotifications {
    return NOTIFICATIONS[this.raw.default_message_notifications] ?? "mentions";
  }

  /** Whether everyone sees how many boosts are missing for the next level. */
  get boostBar(): boolean {
    return this.raw.premium_progress_bar_enabled;
  }

  /** Whether moderators need two-factor authentication for what they do. Only the owner can change it. */
  get moderatorsNeed2FA(): boolean {
    return this.raw.mfa_level === 1;
  }

  /** When invites work again. Null if they are not paused. */
  get invitesPausedUntil(): Date | null {
    return future(this.raw.incidents_data?.invites_disabled_until);
  }

  /** When members can send each other direct messages again. Null if they are not paused. */
  get directMessagesPausedUntil(): Date | null {
    return future(this.raw.incidents_data?.dms_disabled_until);
  }

  /** The server's own emojis. Only kept up to date with the `guildExpressions` intent. */
  get emojis(): Emoji[] {
    return this.raw.emojis.map((raw) => new Emoji(this.#client, this.id, raw));
  }

  /** The server's own stickers. Only kept up to date with the `guildExpressions` intent. */
  get stickers(): Sticker[] {
    return (this.raw.stickers ?? []).map((raw) => new Sticker(this.#client, this.id, raw));
  }

  /** Changes the server. Only what you name changes. */
  async edit(options: EditGuildOptions): Promise<Guild> {
    const { community, systemMessages } = options;
    let features: string[] | undefined;
    let flags: number | undefined;
    if (community !== undefined || systemMessages) {
      // Discord replaces all of them together, and this object may be from before the last change.
      const now = await this.#client.rest.get<RawGuild>(`/guilds/${this.id}`);
      if (community !== undefined) features = [...now.features.filter((feature) => feature !== COMMUNITY), ...(community ? [COMMUNITY] : [])];
      if (systemMessages) flags = systemFlags(now.system_channel_flags, systemMessages);
    }
    const raw = await this.#client.rest.patch<RawGuild>(`/guilds/${this.id}`, {
      body: { ...guildBody(options), features, system_channel_flags: flags },
      reason: options.reason,
    });
    return new Guild(this.#client, raw, this.channels, this.memberCount, this.voiceStates);
  }

  /**
   * Stops a raid: nobody can join with an invite, or members cannot send each other direct messages.
   * What you leave out stays as it is. Needs the `ManageGuild` permission.
   */
  async pause({ invites, directMessages }: PauseOptions): Promise<void> {
    // Discord ends a pause that is left out, so the current one is sent again. It may be newer than this object.
    const complete = invites !== undefined && directMessages !== undefined;
    const now = complete ? this : new Guild(this.#client, await this.#client.rest.get<RawGuild>(`/guilds/${this.id}`));
    await this.#client.rest.put(`/guilds/${this.id}/incident-actions`, {
      body: {
        invites_disabled_until: pauseEnd(invites, now.invitesPausedUntil),
        dms_disabled_until: pauseEnd(directMessages, now.directMessagesPausedUntil),
      },
    });
  }

  /** How many members `removeInactiveMembers()` would remove. Needs the same permissions. */
  async countInactiveMembers({ days, roleIds }: InactiveMemberOptions): Promise<number> {
    const { pruned } = await this.#client.rest.get<{ pruned: number }>(`/guilds/${this.id}/prune`, {
      query: { days: checkDays(days), include_roles: roleIds?.join(",") || undefined },
    });
    return pruned;
  }

  /**
   * Removes everyone who was not online for some days. They can join again. Discord skips members who
   * have a role. Needs the `KickMembers` and `ManageGuild` permissions, or `Administrator` if the owner
   * chose that. In large servers this goes on in the background, and this resolves before it is done.
   */
  async removeInactiveMembers({ days, roleIds, reason }: InactiveMemberOptions & { reason?: string }): Promise<void> {
    await this.#client.rest.post(`/guilds/${this.id}/prune`, {
      body: { days: checkDays(days), include_roles: roleIds, compute_prune_count: false },
      reason,
    });
  }

  /** How many members have each role, by role ID. Without @everyone. */
  async fetchRoleMemberCounts(): Promise<Map<string, number>> {
    return new Map(Object.entries(await this.#client.rest.get<Record<string, number>>(`/guilds/${this.id}/roles/member-counts`)));
  }

  /** Changes how the bot looks in this server only. For everywhere, use `client.editProfile()`. */
  async editBotProfile({ nickname, avatar, banner, bio, reason }: EditBotProfileOptions): Promise<Member> {
    const raw = await this.#client.rest.patch<RawMember>(`/guilds/${this.id}/members/@me`, {
      body: { nick: nickname, avatar: avatar && imageData(avatar), banner: banner && imageData(banner), bio },
      reason,
    });
    return new Member(this.#client, this.id, raw);
  }

  /** What new members see first, without channels if it was never set up. Needs the `ManageGuild` permission while it is turned off. */
  async fetchWelcomeScreen(): Promise<WelcomeScreen> {
    try {
      return readWelcomeScreen(await this.#client.rest.get<RawWelcomeScreen>(`/guilds/${this.id}/welcome-screen`));
    } catch (error) {
      if (error instanceof DiscordAPIError && error.code === NO_WELCOME_SCREEN) return { description: null, channels: [] };
      throw error;
    }
  }

  /** Community servers only. Needs the `ManageGuild` permission. */
  async editWelcomeScreen(options: EditWelcomeScreenOptions): Promise<WelcomeScreen> {
    const raw = await this.#client.rest.patch<RawWelcomeScreen>(`/guilds/${this.id}/welcome-screen`, {
      body: welcomeScreenBody(options),
      reason: options.reason,
    });
    return readWelcomeScreen(raw);
  }

  /** The questions new members get, and the channels everyone sees. */
  async fetchOnboarding(): Promise<Onboarding> {
    return readOnboarding(await this.#client.rest.get<RawOnboarding>(`/guilds/${this.id}/onboarding`));
  }

  /** Community servers only. Needs the `ManageGuild` and `ManageRoles` permissions. */
  async editOnboarding(options: EditOnboardingOptions): Promise<Onboarding> {
    const raw = await this.#client.rest.put<RawOnboarding>(`/guilds/${this.id}/onboarding`, {
      body: onboardingBody(options),
      reason: options.reason,
    });
    return readOnboarding(raw);
  }

  /** Makes the bot leave the server. */
  async leave(): Promise<void> {
    await this.#client.rest.delete(`/users/@me/guilds/${this.id}`);
  }

  /** Fails with a `DiscordAPIError` if the user is not in the server. */
  async fetchMember(userId: string): Promise<Member> {
    const raw = await this.#client.rest.get<RawMember>(`/guilds/${this.id}/members/${segment(userId)}`);
    return new Member(this.#client, this.id, raw);
  }

  /**
   * The server's members in order of user ID, 1000 unless you set `limit`. Higher limits take several
   * requests. Needs the `guildMembers` intent.
   */
  async fetchMembers({ limit = MEMBER_PAGE, after }: { limit?: number; after?: string } = {}): Promise<Member[]> {
    const members: Member[] = [];
    while (members.length < limit) {
      const size = Math.min(limit - members.length, MEMBER_PAGE);
      const page = await this.#client.rest.get<RawMember[]>(`/guilds/${this.id}/members`, {
        query: { limit: size, after: members.at(-1)?.id ?? after },
      });
      for (const raw of page) members.push(new Member(this.#client, this.id, raw));
      if (page.length < size) break;
    }
    return members;
  }

  /**
   * Loads all members, or only some, over the bot's connection. Much faster than `fetchMembers()` for
   * large servers, and the way to fill `members`. All members need the `guildMembers` intent, and Discord
   * allows that once every 30 seconds for each server, so another call waits. Users who are not in the
   * server are left out.
   */
  loadMembers(options: { userIds?: readonly string[] } = {}): Promise<Member[]> {
    return this.#client.loadMembers(this.id, options.userIds);
  }

  /** Members whose username or nickname starts with a text, 100 unless you set `limit`, which can be up to 1000. */
  async searchMembers(query: string, { limit = 100 }: { limit?: number } = {}): Promise<Member[]> {
    const members = await this.#client.rest.get<RawMember[]>(`/guilds/${this.id}/members/search`, {
      query: { query, limit },
    });
    return members.map((raw) => new Member(this.#client, this.id, raw));
  }

  /**
   * Searches the messages of the whole server, 25 at a time. Needs the `ReadMessageHistory` permission,
   * and the Message Content Intent turned on for the bot. `total` can be a little off. If nobody has
   * searched the server for a while, Discord prepares it first, and this waits.
   */
  async searchMessages(options: SearchMessagesOptions = {}): Promise<{ messages: Message[]; total: number }> {
    const { found, total } = await search("messages", () => this.#client.rest.get(`/guilds/${this.id}/messages/search`, { query: searchQuery(options) }));
    return { messages: found.flat().map((raw) => new Message(this.#client, raw)), total };
  }

  /** A member's permissions in the whole server, as Discord calculates them. If the server is cached, `member.can()` is faster. */
  async fetchMemberPermissions(userId: string): Promise<bigint> {
    return this.#fetchPermissions(`member/${segment(userId)}`);
  }

  /** The permissions of a role together with @everyone in the whole server. */
  async fetchRolePermissions(roleId: string): Promise<bigint> {
    return this.#fetchPermissions(`role/${segment(roleId)}`);
  }

  async #fetchPermissions(who: string): Promise<bigint> {
    return BigInt((await this.#client.rest.get<{ permissions: string }>(`/guilds/${this.id}/permissions/${who}`)).permissions);
  }

  /** The server's templates. Needs the `ManageGuild` permission. */
  async fetchTemplates(): Promise<Template[]> {
    const templates = await this.#client.rest.get<RawGuildTemplate[]>(`/guilds/${this.id}/templates`);
    return templates.map((raw) => new Template(this.#client, raw));
  }

  /** Makes a template of the server, without its messages and members. Needs the `ManageGuild` permission. */
  async createTemplate({ name, description }: TemplateOptions): Promise<Template> {
    const raw = await this.#client.rest.post<RawGuildTemplate>(`/guilds/${this.id}/templates`, { body: { name, description } });
    return new Template(this.#client, raw);
  }

  /** Works without the `guildVoiceStates` intent. Fails with a `DiscordAPIError` if the user is not in a voice channel. */
  async fetchVoiceState(userId: string): Promise<VoiceState> {
    const { member: _, ...raw } = await this.#client.rest.get<RawVoiceState>(
      `/guilds/${this.id}/voice-states/${segment(userId)}`,
    );
    return new VoiceState(this.#client, this.id, raw);
  }

  /**
   * The status of voice channels and since when people are in them, by channel ID. Discord may leave out channels
   * that have neither. Needs a connection, so it does not work with `listen()`.
   */
  async fetchVoiceInfo(): Promise<ReadonlyMap<string, VoiceInfo>> {
    await this.shard.send({ op: 43, d: { guild_id: this.id, fields: ["status", "voice_start_time"] } });
    const info = await this.#client.waiters.wait<[ReadonlyMap<string, VoiceInfo>]>(`voiceInfo:${this.id}`, { seconds: ANSWER_TIME });
    if (!info) throw new AypaError("Discord did not answer in time");
    return info;
  }

  /** Where Discord can run voice channels, for the `voiceRegion` option. Some servers have more than others. */
  async fetchVoiceRegions(): Promise<VoiceRegion[]> {
    return (await this.#client.rest.get<RawVoiceRegion[]>(`/guilds/${this.id}/regions`)).map(readRegion);
  }

  /** Whether websites can show the server's widget. Needs the `ManageGuild` permission. See `client.fetchWidget()` for what is in it. */
  async fetchWidgetSettings(): Promise<WidgetSettings> {
    return readWidgetSettings(await this.#client.rest.get<RawWidgetSettings>(`/guilds/${this.id}/widget`));
  }

  /** Needs the `ManageGuild` permission. */
  async editWidget({ enabled, channelId, reason }: Partial<WidgetSettings> & { reason?: string }): Promise<WidgetSettings> {
    const raw = await this.#client.rest.patch<RawWidgetSettings>(`/guilds/${this.id}/widget`, {
      body: { enabled, channel_id: channelId },
      reason,
    });
    return readWidgetSettings(raw);
  }

  /** Asks Discord for all channels, without threads. Use `channels` instead if the server is cached. */
  async fetchChannels(): Promise<Channel[]> {
    const channels = await this.#client.rest.get<RawChannel[]>(`/guilds/${this.id}/channels`);
    return channels.map((raw) => new Channel(this.#client, raw));
  }

  /** Asks Discord for all active threads the bot can see. Use `channels` instead if the server is cached. */
  async fetchActiveThreads(): Promise<Channel[]> {
    const { threads } = await this.#client.rest.get<{ threads: RawChannel[] }>(`/guilds/${this.id}/threads/active`);
    return threads.map((raw) => new Channel(this.#client, raw));
  }

  /** Works for any user, also if they are not in the server. */
  ban(userId: string, options?: BanOptions): Promise<void> {
    return banUser(this.#client, this.id, userId, options);
  }

  /**
   * Bans any number of users, and tells which ones could not be banned, for example because they
   * already are. Needs the `BanMembers` and `ManageGuild` permissions.
   */
  async banMany(userIds: readonly string[], options: BanOptions = {}): Promise<{ banned: string[]; failed: string[] }> {
    const ids = [...new Set(userIds)];
    const result = { banned: [] as string[], failed: [] as string[] };
    for (let i = 0; i < ids.length; i += BAN_BATCH) {
      const batch = ids.slice(i, i + BAN_BATCH);
      try {
        const { banned_users, failed_users } = await this.#client.rest.post<{ banned_users: string[]; failed_users: string[] }>(
          `/guilds/${this.id}/bulk-ban`,
          { body: { user_ids: batch, ...banBody(options) }, reason: options.reason },
        );
        result.banned.push(...banned_users);
        result.failed.push(...failed_users);
      } catch (error) {
        if (!(error instanceof DiscordAPIError && error.code === NOBODY_BANNED)) throw error;
        result.failed.push(...batch);
      }
    }
    return result;
  }

  /** Lets someone join again. */
  async unban(userId: string, reason?: string): Promise<void> {
    await this.#client.rest.delete(`/guilds/${this.id}/bans/${segment(userId)}`, { reason });
  }

  /** Someone's ban and the reason for it. Null if they are not banned. Needs the `BanMembers` permission. */
  async fetchBan(userId: string): Promise<{ user: User; reason: string | null } | null> {
    try {
      const { user, reason } = await this.#client.rest.get<{ user: RawUser; reason: string | null }>(`/guilds/${this.id}/bans/${segment(userId)}`);
      return { user: new User(user), reason };
    } catch (error) {
      if (error instanceof DiscordAPIError && error.code === UNKNOWN_BAN) return null;
      throw error;
    }
  }

  /** Banned users with the reason they were banned for, up to 1000 at a time in order of user ID. */
  async fetchBans(options: { limit?: number; after?: string } = {}): Promise<{ user: User; reason: string | null }[]> {
    const bans = await this.#client.rest.get<{ user: RawUser; reason: string | null }[]>(`/guilds/${this.id}/bans`, {
      query: { ...options },
    });
    return bans.map(({ user, reason }) => ({ user: new User(user), reason }));
  }

  /** Who did what, newest first. Needs the `ViewAuditLog` permission. */
  async fetchAuditLog({ action, userId, limit, before, after }: FetchAuditLogOptions = {}): Promise<AuditLogEntry[]> {
    // Discord would return everything instead.
    if (action !== undefined && !Object.hasOwn(AuditLogActions, action)) {
      throw new AypaError(`Unknown audit log action "${action}"`);
    }
    const log = await this.#client.rest.get<RawAuditLog>(`/guilds/${this.id}/audit-logs`, {
      query: { action_type: action && AuditLogActions[action], user_id: userId, limit, before, after },
    });
    const users = new Map(log.users.map((raw) => [raw.id, new User(raw)]));
    return log.audit_log_entries.map((raw) => new AuditLogEntry(this.id, raw, users.get(raw.user_id ?? "") ?? null));
  }

  /** The server's AutoMod rules. Needs the `ManageGuild` permission. */
  async fetchAutoModRules(): Promise<AutoModRule[]> {
    const rules = await this.#client.rest.get<RawAutoModRule[]>(`/guilds/${this.id}/auto-moderation/rules`);
    return rules.map((raw) => new AutoModRule(this.#client, raw));
  }

  /** Asks Discord for one AutoMod rule. Needs the `ManageGuild` permission. */
  async fetchAutoModRule(ruleId: string): Promise<AutoModRule> {
    return new AutoModRule(this.#client, await this.#client.rest.get<RawAutoModRule>(`/guilds/${this.id}/auto-moderation/rules/${segment(ruleId)}`));
  }

  /** Needs the `ManageGuild` permission, and `ModerateMembers` for rules with a timeout. */
  async createAutoModRule(options: AutoModRuleOptions): Promise<AutoModRule> {
    const raw = await this.#client.rest.post<RawAutoModRule>(`/guilds/${this.id}/auto-moderation/rules`, {
      body: autoModRuleBody(options),
      reason: options.reason,
    });
    return new AutoModRule(this.#client, raw);
  }

  /** The invites of all channels. Needs the `ManageGuild` permission. */
  async fetchInvites(): Promise<Invite[]> {
    const invites = await this.#client.rest.get<RawInvite[]>(`/guilds/${this.id}/invites`);
    return invites.map((raw) => new Invite(this.#client, raw));
  }

  /** The link that the server chose for itself, such as `discord.gg/aypa`. Null if it has none. Needs the `ManageGuild` permission. */
  async fetchVanityInvite(): Promise<VanityInvite | null> {
    const { code, uses } = await this.#client.rest.get<{ code: string | null; uses: number }>(`/guilds/${this.id}/vanity-url`);
    return code ? { code, url: `https://discord.gg/${code}`, uses } : null;
  }

  /** The bots and services that are connected to the server, up to 50. Needs the `ManageGuild` permission. */
  async fetchIntegrations(): Promise<Integration[]> {
    const integrations = await this.#client.rest.get<RawIntegration[]>(`/guilds/${this.id}/integrations`);
    return integrations.map((raw) => readIntegration({ ...raw, guild_id: this.id }));
  }

  /** Removes a bot or service from the server. That also kicks the bot. Needs the `ManageGuild` permission. */
  async removeIntegration(integrationId: string, reason?: string): Promise<void> {
    await this.#client.rest.delete(`/guilds/${this.id}/integrations/${segment(integrationId)}`, { reason });
  }

  /** Asks Discord for one role, for when `roles` may be out of date. */
  async fetchRole(roleId: string): Promise<Role> {
    return new Role(this.#client, this.id, await this.#client.rest.get<RawRole>(`/guilds/${this.id}/roles/${segment(roleId)}`));
  }

  /** Asks Discord for one emoji. */
  async fetchEmoji(emojiId: string): Promise<Emoji> {
    return new Emoji(this.#client, this.id, await this.#client.rest.get<RawEmoji>(`/guilds/${this.id}/emojis/${segment(emojiId)}`));
  }

  /** Asks Discord for one sticker. */
  async fetchSticker(stickerId: string): Promise<Sticker> {
    return new Sticker(this.#client, this.id, await this.#client.rest.get<RawSticker>(`/guilds/${this.id}/stickers/${segment(stickerId)}`));
  }

  /** Asks Discord for one event, also if it is running or has ended. */
  async fetchScheduledEvent(eventId: string): Promise<ScheduledEvent> {
    const raw = await this.#client.rest.get<RawScheduledEvent>(`/guilds/${this.id}/scheduled-events/${segment(eventId)}`, { query: { with_user_count: true } });
    return new ScheduledEvent(this.#client, raw);
  }

  /** Asks Discord for the emojis, for when `emojis` may be out of date. */
  async fetchEmojis(): Promise<Emoji[]> {
    const emojis = await this.#client.rest.get<RawEmoji[]>(`/guilds/${this.id}/emojis`);
    return emojis.map((raw) => new Emoji(this.#client, this.id, raw));
  }

  /** Needs the `CreateGuildExpressions` permission. */
  async createEmoji(options: EmojiOptions): Promise<Emoji> {
    const raw = await this.#client.rest.post<RawEmoji>(`/guilds/${this.id}/emojis`, {
      body: emojiCreateBody(options),
      reason: options.reason,
    });
    return new Emoji(this.#client, this.id, raw);
  }

  /** Asks Discord for the stickers, for when `stickers` may be out of date. */
  async fetchStickers(): Promise<Sticker[]> {
    const stickers = await this.#client.rest.get<RawSticker[]>(`/guilds/${this.id}/stickers`);
    return stickers.map((raw) => new Sticker(this.#client, this.id, raw));
  }

  /** Needs the `CreateGuildExpressions` permission. */
  async createSticker(options: StickerOptions): Promise<Sticker> {
    const raw = await this.#client.rest.post<RawSticker>(`/guilds/${this.id}/stickers`, {
      body: stickerForm(options),
      reason: options.reason,
    });
    return new Sticker(this.#client, this.id, raw);
  }

  /** The sounds of the server's soundboard. Play one with `channel.playSound()`. */
  async fetchSounds(): Promise<Sound[]> {
    const { items } = await this.#client.rest.get<{ items: RawSound[] }>(`/guilds/${this.id}/soundboard-sounds`);
    return items.map((raw) => new Sound(this.#client, raw));
  }

  /** Asks Discord for one sound of the server. */
  async fetchSound(soundId: string): Promise<Sound> {
    return new Sound(this.#client, await this.#client.rest.get<RawSound>(`/guilds/${this.id}/soundboard-sounds/${segment(soundId)}`));
  }

  /** Needs the `CreateGuildExpressions` permission. */
  async createSound(options: SoundOptions): Promise<Sound> {
    const raw = await this.#client.rest.post<RawSound>(`/guilds/${this.id}/soundboard-sounds`, {
      body: soundBody(options),
      reason: options.reason,
    });
    return new Sound(this.#client, raw);
  }

  /** The events that have not ended yet. */
  async fetchScheduledEvents(): Promise<ScheduledEvent[]> {
    const events = await this.#client.rest.get<RawScheduledEvent[]>(`/guilds/${this.id}/scheduled-events`, {
      query: { with_user_count: true },
    });
    return events.map((raw) => new ScheduledEvent(this.#client, raw));
  }

  /** Needs the `CreateEvents` permission. */
  async createScheduledEvent(options: ScheduledEventOptions): Promise<ScheduledEvent> {
    const raw = await this.#client.rest.post<RawScheduledEvent>(`/guilds/${this.id}/scheduled-events`, {
      // 2 means that only members of the server can see it, which is all Discord offers.
      body: { ...(await scheduledEventBody(this.#client, options)), privacy_level: 2 },
      reason: options.reason,
    });
    return new ScheduledEvent(this.#client, raw);
  }

  /**
   * The people who asked to join, in a server where the team decides who gets in. New in Discord, so it may still change.
   */
  async fetchJoinRequests(options: FetchJoinRequestsOptions = {}): Promise<{ requests: JoinRequest[]; total: number }> {
    const { guild_join_requests: requests = [], total = requests.length } = await this.#client.rest.get<{ guild_join_requests?: RawJoinRequest[]; total?: number }>(
      `/guilds/${this.id}/requests`,
      { query: joinRequestsQuery(options) },
    );
    return { requests: requests.map((raw) => new JoinRequest(this.#client, raw)), total };
  }

  /** The webhooks of all channels. Needs the `ManageWebhooks` permission. */
  async fetchWebhooks(): Promise<Webhook[]> {
    const webhooks = await this.#client.rest.get<RawWebhook[]>(`/guilds/${this.id}/webhooks`);
    return webhooks.map((raw) => new Webhook(raw, this.#client));
  }

  /** Makes a channel. */
  async createChannel(options: CreateChannelOptions): Promise<Channel> {
    const raw = await this.#client.rest.post<RawChannel>(`/guilds/${this.id}/channels`, {
      body: channelBody(options),
      reason: options.reason,
    });
    return new Channel(this.#client, raw);
  }

  /** Makes a role. */
  async createRole(options: RoleOptions & { name: string }): Promise<Role> {
    const raw = await this.#client.rest.post<RawRole>(`/guilds/${this.id}/roles`, {
      body: roleBody(options),
      reason: options.reason,
    });
    return new Role(this.#client, this.id, raw);
  }

  /** The name. */
  toString(): string {
    return this.name;
  }
}

interface RawWidgetSettings {
  enabled: boolean;
  channel_id: string | null;
}

function readWidgetSettings({ enabled, channel_id }: RawWidgetSettings): WidgetSettings {
  return { enabled, channelId: channel_id };
}

function systemFlags(flags: number, changes: Partial<SystemMessages>): number {
  for (const [name, on] of Object.entries(changes)) {
    if (!Object.hasOwn(SYSTEM_MESSAGES, name)) throw new AypaError(`Unknown system message "${name}". Use one of: ${Object.keys(SYSTEM_MESSAGES).join(", ")}`);
    const bit = SYSTEM_MESSAGES[name as keyof SystemMessages];
    if (on !== undefined) flags = on ? flags & ~bit : flags | bit;
  }
  return flags;
}

function guildBody(options: EditGuildOptions): object {
  const { icon, banner, inviteBackground, verificationLevel, mediaFilter, notifications, afkMinutes } = options;
  return {
    name: options.name,
    description: options.description,
    system_channel_id: options.systemChannelId,
    icon: icon && imageData(icon),
    banner: banner && imageData(banner),
    splash: inviteBackground && imageData(inviteBackground),
    verification_level: levelBody("verificationLevel", VERIFICATION_LEVELS, verificationLevel),
    explicit_content_filter: levelBody("mediaFilter", MEDIA_FILTERS, mediaFilter),
    default_message_notifications: levelBody("notifications", NOTIFICATIONS, notifications),
    afk_channel_id: options.afkChannelId,
    afk_timeout: afkMinutes && afkMinutes * 60,
    rules_channel_id: options.rulesChannelId,
    public_updates_channel_id: options.updatesChannelId,
    safety_alerts_channel_id: options.alertsChannelId,
    preferred_locale: options.locale,
    premium_progress_bar_enabled: options.boostBar,
  };
}

/** Discord has numbers for these, starting at 0. */
function levelBody<T extends string>(option: string, levels: readonly T[], level: T | undefined): number | undefined {
  if (level === undefined) return undefined;
  const number = levels.indexOf(level);
  if (number < 0) throw new AypaError(`"${option}" has to be one of ${levels.join(", ")}, got "${level}"`);
  return number;
}

function future(time: string | null | undefined): Date | null {
  const date = time ? new Date(time) : null;
  return date && date.getTime() > Date.now() ? date : null;
}

function pauseEnd(hours: number | undefined, current: Date | null): string | null {
  if (hours === undefined) return current?.toISOString() ?? null;
  if (!(hours >= 0 && hours <= MAX_PAUSE_HOURS)) throw new AypaError(`A pause can be up to ${MAX_PAUSE_HOURS} hours, got ${hours}`);
  return hours ? new Date(Date.now() + hours * 3_600_000).toISOString() : null;
}

/** Discord uses 7 days if there is no number, which would remove far more people than expected. */
function checkDays(days: number): number {
  if (!Number.isInteger(days) || days < 1 || days > 30) throw new AypaError(`"days" has to be a whole number from 1 to 30, got ${days}`);
  return days;
}
