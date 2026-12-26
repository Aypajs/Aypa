import type { Client } from "../client.js";
import { segment } from "../rest/route.js";
import type { RawChannel, RawGuild, RawMember, RawRole, RawUser, RawWebhook } from "../types/index.js";
import { Channel, channelBody, type CreateChannelOptions } from "./channel.js";
import { type BanOptions, banUser, Member } from "./member.js";
import { Role, roleBody, type RoleOptions } from "./role.js";
import { User } from "./user.js";
import { Webhook } from "./webhook.js";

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

  constructor(client: Client, raw: RawGuild, channels: ReadonlyMap<string, Channel> = new Map(), memberCount = 0) {
    this.#client = client;
    const { roles, ...info } = raw;
    this.raw = info;
    this.roles = new Map(roles.map((role) => [role.id, new Role(client, raw.id, role)]));
    this.channels = channels;
    this.memberCount = memberCount;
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

  async edit(options: EditGuildOptions): Promise<Guild> {
    const raw = await this.#client.rest.patch<RawGuild>(`/guilds/${this.id}`, {
      body: { name: options.name, description: options.description, system_channel_id: options.systemChannelId },
      reason: options.reason,
    });
    return new Guild(this.#client, raw, this.channels, this.memberCount);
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

  /** Asks Discord for all channels, without threads. Use `channels` instead if the server is cached. */
  async fetchChannels(): Promise<Channel[]> {
    const channels = await this.#client.rest.get<RawChannel[]>(`/guilds/${this.id}/channels`);
    return channels.map((raw) => new Channel(this.#client, raw));
  }

  /** Works for any user, also if they are not in the server. */
  ban(userId: string, options?: BanOptions): Promise<void> {
    return banUser(this.#client, this.id, userId, options);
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
