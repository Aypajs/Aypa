import type { Client } from "../client.js";
import { AypaError, DiscordAPIError } from "../errors.js";
import { segment } from "../rest/route.js";
import type {
  RawAuditLog,
  RawAutoModRule,
  RawChannel,
  RawEmoji,
  RawGuild,
  RawInvite,
  RawMember,
  RawRole,
  RawScheduledEvent,
  RawSound,
  RawSticker,
  RawUser,
  RawVoiceState,
  RawWebhook,
} from "../types/index.js";
import { AuditLogActions, AuditLogEntry, type FetchAuditLogOptions } from "./audit-log.js";
import { AutoModRule, autoModRuleBody, type AutoModRuleOptions } from "./auto-mod.js";
import { Channel, channelBody, type CreateChannelOptions } from "./channel.js";
import { Emoji, emojiCreateBody, type EmojiOptions } from "./emoji.js";
import { Invite } from "./invite.js";
import { banBody, type BanOptions, banUser, Member } from "./member.js";
import { Role, roleBody, type RoleOptions } from "./role.js";
import { ScheduledEvent, scheduledEventBody, type ScheduledEventOptions } from "./scheduled-event.js";
import { Sound, soundBody, type SoundOptions } from "./sound.js";
import { Sticker, stickerForm, type StickerOptions } from "./sticker.js";
import { User } from "./user.js";
import { VoiceState } from "./voice.js";
import { Webhook } from "./webhook.js";

/** The most members Discord returns at once. */
const MEMBER_PAGE = 1000;
/** The most users Discord bans at once. */
const BAN_BATCH = 200;
/** Discord's error code for when none of the users could be banned. */
const NOBODY_BANNED = 500000;

export interface EditGuildOptions {
  name?: string;
  description?: string | null;
  /** Where Discord posts join and boost messages. Null turns them off. */
  systemChannelId?: string | null;
  /** Shown in the server's audit log. */
  reason?: string;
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

  get id(): string {
    return this.raw.id;
  }

  get name(): string {
    return this.raw.name;
  }

  get ownerId(): string {
    return this.raw.owner_id;
  }

  get description(): string | null {
    return this.raw.description;
  }

  /** Null if the server has no icon. */
  get iconURL(): string | null {
    const { id, icon } = this.raw;
    return icon && `https://cdn.discordapp.com/icons/${id}/${icon}.${icon.startsWith("a_") ? "gif" : "png"}`;
  }

  /** The server's own emojis. Only kept up to date with the `guildExpressions` intent. */
  get emojis(): Emoji[] {
    return this.raw.emojis.map((raw) => new Emoji(this.#client, this.id, raw));
  }

  /** The server's own stickers. Only kept up to date with the `guildExpressions` intent. */
  get stickers(): Sticker[] {
    return (this.raw.stickers ?? []).map((raw) => new Sticker(this.#client, this.id, raw));
  }

  async edit(options: EditGuildOptions): Promise<Guild> {
    const raw = await this.#client.rest.patch<RawGuild>(`/guilds/${this.id}`, {
      body: { name: options.name, description: options.description, system_channel_id: options.systemChannelId },
      reason: options.reason,
    });
    return new Guild(this.#client, raw, this.channels, this.memberCount, this.voiceStates);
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

  /** Members whose username or nickname starts with a text, 100 unless you set `limit`, which can be up to 1000. */
  async searchMembers(query: string, { limit = 100 }: { limit?: number } = {}): Promise<Member[]> {
    const members = await this.#client.rest.get<RawMember[]>(`/guilds/${this.id}/members/search`, {
      query: { query, limit },
    });
    return members.map((raw) => new Member(this.#client, this.id, raw));
  }

  /** Works without the `guildVoiceStates` intent. Fails with a `DiscordAPIError` if the user is not in a voice channel. */
  async fetchVoiceState(userId: string): Promise<VoiceState> {
    const { member: _, ...raw } = await this.#client.rest.get<RawVoiceState>(
      `/guilds/${this.id}/voice-states/${segment(userId)}`,
    );
    return new VoiceState(this.#client, this.id, raw);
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

  async unban(userId: string, reason?: string): Promise<void> {
    await this.#client.rest.delete(`/guilds/${this.id}/bans/${segment(userId)}`, { reason });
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

  /** The webhooks of all channels. Needs the `ManageWebhooks` permission. */
  async fetchWebhooks(): Promise<Webhook[]> {
    const webhooks = await this.#client.rest.get<RawWebhook[]>(`/guilds/${this.id}/webhooks`);
    return webhooks.map((raw) => new Webhook(raw, this.#client));
  }

  async createChannel(options: CreateChannelOptions): Promise<Channel> {
    const raw = await this.#client.rest.post<RawChannel>(`/guilds/${this.id}/channels`, {
      body: channelBody(options),
      reason: options.reason,
    });
    return new Channel(this.#client, raw);
  }

  async createRole(options: RoleOptions & { name: string }): Promise<Role> {
    const raw = await this.#client.rest.post<RawRole>(`/guilds/${this.id}/roles`, {
      body: roleBody(options),
      reason: options.reason,
    });
    return new Role(this.#client, this.id, raw);
  }

  toString(): string {
    return this.name;
  }
}
