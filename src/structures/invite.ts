import type { Client } from "../client.js";
import { AypaError } from "../errors.js";
import { segment } from "../rest/route.js";
import type { GatewayEvents, RawInvite } from "../types/index.js";
import { User } from "./user.js";

export interface InviteOptions {
  /** How long the invite works, up to 168, which is 7 days. 0 means forever. Default: 24. */
  hours?: number;
  /** How many people can use it, up to 100. Default: 0, which means no limit. */
  maxUses?: number;
  /** Remove people again when they go offline, unless they were given a role. Default: false. */
  temporary?: boolean;
  /** Always make a new invite, also if there is a similar one. Default: false. */
  unique?: boolean;
  /** Only these users can see and use the invite. Up to 1000 IDs. */
  userIds?: readonly string[];
  /** Roles that people get when they join with the invite. Needs the `ManageRoles` permission. */
  roleIds?: readonly string[];
  /** For voice channels: the ID of an app whose Activity starts. */
  activityId?: string;
  /** For voice channels: the ID of a user whose stream opens. They have to be streaming there. */
  streamerId?: string;
  /** Shown in the server's audit log. */
  reason?: string;
}

/** The link that a server chose for itself. */
export interface VanityInvite {
  /** The part of the link after `discord.gg/`. */
  code: string;
  /** The link to the server. */
  url: string;
  /** How many people have used it. */
  uses: number;
}

/** An invite that was deleted. */
export interface DeletedInvite {
  /** The part of the link after `discord.gg/`. */
  code: string;
  /** The ID of the channel. */
  channelId: string;
  /** Null for group chats. */
  guildId: string | null;
}

/** The most users Discord adds to an invite at once. */
const USER_BATCH = 1000;

/** An invite to a server. */
export class Invite {
  readonly #client: Client;

  constructor(
    client: Client,
    /** The data exactly as Discord sent it. The `inviteCreate` event has other fields than fetched invites. */
    readonly raw: RawInvite | GatewayEvents["INVITE_CREATE"],
  ) {
    this.#client = client;
  }

  /** The part of the link after `discord.gg/`. */
  get code(): string {
    return this.raw.code;
  }

  /** The link to the invite. */
  get url(): string {
    return `https://discord.gg/${this.code}`;
  }

  /** The ID of the server. */
  get guildId(): string | null {
    return ("channel_id" in this.raw ? this.raw.guild_id : this.raw.guild?.id) ?? null;
  }

  /** The name of the server. Null for invites from `inviteCreate` and to group chats. */
  get guildName(): string | null {
    return this.#guild?.name ?? null;
  }

  /** About how many members the server has. Null for invites that are not from `client.fetchInvite()`. */
  get memberCount(): number | null {
    return "channel_id" in this.raw ? null : (this.raw.approximate_member_count ?? null);
  }

  /** About how many members of the server are online. Null for invites that are not from `client.fetchInvite()`. */
  get onlineCount(): number | null {
    return "channel_id" in this.raw ? null : (this.raw.approximate_presence_count ?? null);
  }

  get #guild(): RawInvite["guild"] {
    return "channel_id" in this.raw ? undefined : this.raw.guild;
  }

  /** The ID of the channel. */
  get channelId(): string | null {
    return "channel_id" in this.raw ? this.raw.channel_id : (this.raw.channel?.id ?? null);
  }

  /** Who made the invite. Null for the server's own link. */
  get inviter(): User | null {
    return this.raw.inviter ? new User(this.raw.inviter) : null;
  }

  /** The ID of the app whose Activity starts. Null for other invites. */
  get activityId(): string | null {
    return this.raw.target_application?.id ?? null;
  }

  /** Whose stream opens. Null for other invites. */
  get streamer(): User | null {
    return this.raw.target_user ? new User(this.raw.target_user) : null;
  }

  /** How often it was used. Null for invites from `client.fetchInvite()`, because Discord leaves it out. */
  get uses(): number | null {
    return this.raw.uses ?? null;
  }

  /** 0 means no limit. Null for invites from `client.fetchInvite()`. */
  get maxUses(): number | null {
    return this.raw.max_uses ?? null;
  }

  /** Null if the invite works forever. */
  get expiresAt(): Date | null {
    const { raw } = this;
    if ("expires_at" in raw && raw.expires_at) return new Date(raw.expires_at);
    return raw.max_age && raw.created_at ? new Date(Date.parse(raw.created_at) + raw.max_age * 1000) : null;
  }

  /** Lets more users in, for invites that were made with `userIds`. Needs `ManageGuild`, unless the bot made the invite. */
  addUsers(userIds: readonly string[]): Promise<void> {
    return this.#changeUsers("bulk-add", userIds);
  }

  /** The opposite of `addUsers()`. */
  removeUsers(userIds: readonly string[]): Promise<void> {
    return this.#changeUsers("bulk-delete", userIds);
  }

  /** Needs the `ManageChannels` permission in the channel, or `ManageGuild`. */
  async delete(reason?: string): Promise<void> {
    await this.#client.rest.delete(`/invites/${segment(this.code)}`, { reason });
  }

  async #changeUsers(action: string, userIds: readonly string[]): Promise<void> {
    for (let i = 0; i < userIds.length; i += USER_BATCH) {
      const body = { user_ids: userIds.slice(i, i + USER_BATCH) };
      await this.#client.rest.post(`/invites/${segment(this.code)}/target-users/${action}`, { body });
    }
  }

  /** The link. */
  toString(): string {
    return this.url;
  }
}

export function inviteBody({ hours, maxUses, temporary, unique, userIds, roleIds, activityId, streamerId }: InviteOptions): object {
  if (activityId !== undefined && streamerId !== undefined) throw new AypaError("An invite opens either an Activity or a stream, not both");
  return {
    target_type: streamerId !== undefined ? 1 : activityId !== undefined ? 2 : undefined,
    target_user_id: streamerId,
    target_application_id: activityId,
    max_age: hours === undefined ? undefined : Math.round(hours * 3600),
    max_uses: maxUses,
    temporary,
    unique,
    target_user_ids: userIds,
    role_ids: roleIds,
  };
}

/** Finds the code in a link such as "https://discord.gg/code". */
export function inviteCode(invite: string): string {
  return /(?:discord\.gg|discord(?:app)?\.com\/invite)\/([\w-]+)/i.exec(invite)?.[1] ?? invite;
}
