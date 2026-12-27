import type { Client } from "../client.js";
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
  /** Shown in the server's audit log. */
  reason?: string;
}

export interface DeletedInvite {
  code: string;
  channelId: string;
  /** Null for group chats. */
  guildId: string | null;
}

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

  get code(): string {
    return this.raw.code;
  }

  get url(): string {
    return `https://discord.gg/${this.code}`;
  }

  get guildId(): string | null {
    return ("channel_id" in this.raw ? this.raw.guild_id : this.raw.guild?.id) ?? null;
  }

  get channelId(): string | null {
    return "channel_id" in this.raw ? this.raw.channel_id : (this.raw.channel?.id ?? null);
  }

  /** Who made the invite. Null for the server's own link. */
  get inviter(): User | null {
    return this.raw.inviter ? new User(this.raw.inviter) : null;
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

  /** Needs the `ManageChannels` permission in the channel, or `ManageGuild`. */
  async delete(reason?: string): Promise<void> {
    await this.#client.rest.delete(`/invites/${segment(this.code)}`, { reason });
  }

  /** The link. */
  toString(): string {
    return this.url;
  }
}

export function inviteBody({ hours, maxUses, temporary, unique }: InviteOptions): object {
  return {
    max_age: hours === undefined ? undefined : Math.round(hours * 3600),
    max_uses: maxUses,
    temporary,
    unique,
  };
}

/** Finds the code in a link such as "https://discord.gg/code". */
export function inviteCode(invite: string): string {
  return /(?:discord\.gg|discord(?:app)?\.com\/invite)\/([\w-]+)/i.exec(invite)?.[1] ?? invite;
}
