import type { RawUser } from "../types/index.js";
import { createdAt } from "./snowflake.js";

const CDN = "https://cdn.discordapp.com";

export function decorationURL(decoration: { asset: string } | null | undefined): string | null {
  return decoration ? `${CDN}/avatar-decoration-presets/${decoration.asset}.png` : null;
}

/** The short text next to someone's name, which stands for a server they are in. */
export interface ServerTag {
  /** Up to 4 characters. */
  text: string;
  /** The ID of the server. */
  guildId: string;
  /** The small picture before the text. */
  badgeURL: string | null;
}

/** A Discord user or bot. */
export class User {
  constructor(
    /** The data exactly as Discord sent it. */
    readonly raw: RawUser,
  ) {}

  /** The ID of the user. */
  get id(): string {
    return this.raw.id;
  }

  /** The name that nobody else has. */
  get username(): string {
    return this.raw.username;
  }

  /** The name shown in Discord: the display name if there is one, otherwise the username. */
  get displayName(): string {
    return this.raw.global_name ?? this.raw.username;
  }

  /** `name#1234` for bots and other accounts with a discriminator, otherwise the username. */
  get tag(): string {
    const { username, discriminator } = this.raw;
    return discriminator && discriminator !== "0" ? `${username}#${discriminator}` : username;
  }

  /** The tag of a server that they show next to their name. Null if they show none. */
  get serverTag(): ServerTag | null {
    const { identity_enabled: shown, identity_guild_id: guildId, tag, badge } = this.raw.primary_guild ?? {};
    if (!shown || !guildId || !tag) return null;
    return { text: tag, guildId, badgeURL: badge ? `${CDN}/guild-tag-badges/${guildId}/${badge}.png` : null };
  }

  /** Whether this is a bot. */
  get bot(): boolean {
    return this.raw.bot ?? false;
  }

  /** When the account was made. */
  get createdAt(): Date {
    return createdAt(this.id);
  }

  /** Avatar image URL, falling back to the default avatar. */
  get avatarURL(): string {
    const { id, avatar, discriminator } = this.raw;
    if (avatar) return `${CDN}/avatars/${id}/${avatar}.${avatar.startsWith("a_") ? "gif" : "png"}`;
    const index =
      discriminator && discriminator !== "0" ? Number(discriminator) % 5 : Number((BigInt(id) >> 22n) % 6n);
    return `${CDN}/embed/avatars/${index}.png`;
  }

  /** The picture around their avatar. Null if there is none. */
  get avatarDecorationURL(): string | null {
    return decorationURL(this.raw.avatar_decoration_data);
  }

  /** Null if there is no banner, and for users who were not fetched with `client.fetchUser()`. */
  get bannerURL(): string | null {
    const { id, banner } = this.raw;
    return banner ? `${CDN}/banners/${id}/${banner}.${banner.startsWith("a_") ? "gif" : "png"}` : null;
  }

  /** Mentions the user when put in a message. */
  toString(): string {
    return `<@${this.id}>`;
  }
}
