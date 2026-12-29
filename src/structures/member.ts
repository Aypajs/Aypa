import type { Client } from "../client.js";
import { AypaError } from "../errors.js";
import { segment } from "../rest/route.js";
import type { RawMember } from "../types/index.js";
import type { Channel } from "./channel.js";
import type { Guild } from "./guild.js";
import type { ChannelMessageOptions, Message } from "./message.js";
import { ALL_PERMISSIONS, permissionBit, type PermissionName, Permissions } from "./permissions.js";
import type { Presence } from "./presence.js";
import type { Role } from "./role.js";
import { User } from "./user.js";
import type { VoiceState } from "./voice.js";

/** 28 days, the longest Discord allows. */
const MAX_TIMEOUT_MINUTES = 28 * 24 * 60;

export interface TimeoutOptions {
  /** Up to 40320, which is 28 days. */
  minutes: number;
  /** Shown in the server's audit log. */
  reason?: string;
}

export interface BanOptions {
  /** Also delete the messages the user sent in the last days, from 0 to 7. Default: 0. */
  deleteMessageDays?: number;
  /** Shown in the server's audit log. */
  reason?: string;
}

/** A user in a server, with their nickname, roles and permissions there. */
export class Member {
  readonly #client: Client;
  /** The account, which is the same in every server. */
  readonly user: User;

  constructor(
    client: Client,
    /** The ID of the server. */
    readonly guildId: string,
    /** The data Discord sent. `permissions` is only set in interactions. */
    readonly raw: RawMember & { permissions?: string },
  ) {
    this.#client = client;
    this.user = new User(raw.user);
  }

  /** The user's ID. */
  get id(): string {
    return this.raw.user.id;
  }

  /** The server, if it is cached. */
  get guild(): Guild | null {
    return this.#client.guilds.get(this.guildId) ?? null;
  }

  /** The name in this server. Null if there is none. */
  get nickname(): string | null {
    return this.raw.nick ?? null;
  }

  /** The name shown in the server: the nickname if there is one. */
  get displayName(): string {
    return this.raw.nick ?? this.user.displayName;
  }

  /** The avatar shown in the server. */
  get avatarURL(): string {
    const { avatar } = this.raw;
    if (!avatar) return this.user.avatarURL;
    const extension = avatar.startsWith("a_") ? "gif" : "png";
    return `https://cdn.discordapp.com/guilds/${this.guildId}/users/${this.id}/avatars/${avatar}.${extension}`;
  }

  /** The IDs of the member's roles, without @everyone. */
  get roleIds(): string[] {
    return this.raw.roles;
  }

  /** Null for some guests. */
  get joinedAt(): Date | null {
    return this.raw.joined_at ? new Date(this.raw.joined_at) : null;
  }

  /**
   * The voice channel they are in, and the actions for it. Null if they are in none. Needs the
   * `guildVoiceStates` intent and the server to be cached; otherwise use `guild.fetchVoiceState()`.
   */
  get voice(): VoiceState | null {
    return this.guild?.voiceStates.get(this.id) ?? null;
  }

  /**
   * Whether they are online and what they are doing. Null if they are offline. Needs the
   * `guildPresences` intent and `cache: { presences: true }`.
   */
  get presence(): Presence | null {
    return this.#client.cache.presencesOf(this.guildId).get(this.id) ?? null;
  }

  /** When the current timeout ends. Null if the member is not timed out. */
  get timedOutUntil(): Date | null {
    const until = this.raw.communication_disabled_until;
    return until && Date.parse(until) > Date.now() ? new Date(until) : null;
  }

  /**
   * Permission bitfield. In interactions these are the permissions in that channel, and otherwise
   * the ones in the whole server, which needs the server to be cached.
   */
  get permissions(): bigint {
    return this.raw.permissions === undefined ? this.#serverPermissions() : BigInt(this.raw.permissions);
  }

  /**
   * Whether the member has a permission. Pass a channel to include that channel's own settings. Fails
   * for channels the bot cannot see, unless you ask about the bot itself.
   */
  can(permission: PermissionName, channel?: Channel): boolean {
    const bit = permissionBit(permission);
    const permissions = channel ? this.permissionsIn(channel) : this.permissions;
    return (permissions & (bit | Permissions.Administrator)) !== 0n;
  }

  /**
   * Whether the member's highest role is above the other member's. Check this before one member
   * moderates another through your bot, because Discord only compares the bot's own role.
   */
  outranks(other: Member): boolean {
    const guild = this.#cachedGuild();
    if (this.id === other.id || other.id === guild.ownerId) return false;
    if (this.id === guild.ownerId) return true;
    const mine = highestRole(guild, this);
    const theirs = highestRole(guild, other);
    if (!mine || !theirs) return mine !== undefined;
    // Of two roles at the same position, the older one is higher.
    return mine.position === theirs.position
      ? BigInt(mine.id) < BigInt(theirs.id)
      : mine.position > theirs.position;
  }

  /** Stops the member from talking and reacting for a while. */
  timeout({ minutes, reason }: TimeoutOptions): Promise<Member> {
    if (!(minutes > 0 && minutes <= MAX_TIMEOUT_MINUTES)) {
      return Promise.reject(new AypaError(`A timeout has to be between 0 and ${MAX_TIMEOUT_MINUTES} minutes, got ${minutes}`));
    }
    const until = new Date(Date.now() + minutes * 60_000).toISOString();
    return this.#edit({ communication_disabled_until: until }, reason);
  }

  /** Lets the member write and speak again. */
  removeTimeout(reason?: string): Promise<Member> {
    return this.#edit({ communication_disabled_until: null }, reason);
  }

  /** Changes the nickname. Null removes it. */
  setNickname(nickname: string | null, reason?: string): Promise<Member> {
    return this.#edit({ nick: nickname }, reason);
  }

  /** Gives the member a role. */
  async addRole(roleId: string, reason?: string): Promise<void> {
    await this.#client.rest.put(`${this.#path}/roles/${segment(roleId)}`, { reason });
  }

  /** Takes a role from the member. */
  async removeRole(roleId: string, reason?: string): Promise<void> {
    await this.#client.rest.delete(`${this.#path}/roles/${segment(roleId)}`, { reason });
  }

  /** Removes the member from the server. They can come back with an invite. */
  async kick(reason?: string): Promise<void> {
    await this.#client.rest.delete(this.#path, { reason });
  }

  /** Removes the member and keeps them from joining again. */
  ban(options?: BanOptions): Promise<void> {
    return banUser(this.#client, this.guildId, this.id, options);
  }

  /** Sends a direct message. Fails if the user does not accept them. */
  send(message: string | ChannelMessageOptions): Promise<Message> {
    return this.#client.sendDirectMessage(this.id, message);
  }

  /** Mentions the user when put in a message. */
  toString(): string {
    return `<@${this.id}>`;
  }

  get #path(): string {
    return `/guilds/${this.guildId}/members/${this.id}`;
  }

  async #edit(body: object, reason?: string): Promise<Member> {
    return new Member(this.#client, this.guildId, await this.#client.rest.patch<RawMember>(this.#path, { body, reason }));
  }

  #cachedGuild(): Guild {
    const guild = this.guild;
    if (!guild) {
      throw new AypaError('This needs the server\'s roles. Add the "guilds" intent and keep the cache turned on');
    }
    return guild;
  }

  #serverPermissions(): bigint {
    const guild = this.#cachedGuild();
    if (this.id === guild.ownerId) return ALL_PERMISSIONS;
    // The @everyone role has the same ID as the server.
    let bits = guild.roles.get(guild.id)?.permissions ?? 0n;
    for (const id of this.roleIds) bits |= guild.roles.get(id)?.permissions ?? 0n;
    if (bits & Permissions.Administrator) return ALL_PERMISSIONS;
    return this.#whileTimedOut(bits);
  }

  /** Everything the member may do in a channel. @internal */
  permissionsIn(channel: Channel): bigint {
    let bits = this.#serverPermissions();
    if (bits & Permissions.Administrator) return bits;
    // Threads use the settings of the channel they are in.
    const source = this.#client.channels.get((channel.isThread && channel.parentId) || channel.id) ?? channel;
    if (source.hidden) {
      if (this.id === this.#client.user.id) return 0n;
      throw new AypaError(
        `The bot cannot see channel ${channel.id}, so Discord hides its permission settings. In a command, use can() without a channel`,
      );
    }
    const overwrites = source.raw.permission_overwrites;
    if (!overwrites || channel.guildId !== this.guildId) {
      throw new AypaError(`The permission settings of channel ${channel.id} are not available in this server`);
    }
    const apply = (matching: typeof overwrites) => {
      for (const { deny } of matching) bits &= ~BigInt(deny);
      for (const { allow } of matching) bits |= BigInt(allow);
    };
    apply(overwrites.filter(({ id }) => id === this.guildId));
    apply(overwrites.filter(({ id, type }) => type === 0 && this.roleIds.includes(id)));
    apply(overwrites.filter(({ id, type }) => type === 1 && id === this.id));
    return bits & Permissions.ViewChannel ? this.#whileTimedOut(bits) : 0n;
  }

  /** Discord only leaves members who are timed out able to read. */
  #whileTimedOut(bits: bigint): bigint {
    return this.timedOutUntil ? bits & (Permissions.ViewChannel | Permissions.ReadMessageHistory) : bits;
  }
}

function highestRole(guild: Guild, member: Member): Role | undefined {
  return member.roleIds
    .map((id) => guild.roles.get(id))
    .filter((role) => role !== undefined)
    .sort((a, b) => b.position - a.position || (BigInt(a.id) < BigInt(b.id) ? -1 : 1))[0];
}

export async function banUser(client: Client, guildId: string, userId: string, options: BanOptions = {}): Promise<void> {
  await client.rest.put(`/guilds/${guildId}/bans/${segment(userId)}`, {
    body: banBody(options),
    reason: options.reason,
  });
}

export function banBody({ deleteMessageDays = 0 }: BanOptions): object {
  return { delete_message_seconds: Math.round(deleteMessageDays * 86_400) };
}
