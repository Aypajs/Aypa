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

/** By Discord's number. */
const BADGES = {
  0: "staff",
  1: "partner",
  2: "hypeSquadEvents",
  3: "bugHunter",
  6: "bravery",
  7: "brilliance",
  8: "balance",
  9: "earlySupporter",
  14: "goldBugHunter",
  16: "verifiedBot",
  17: "earlyBotDeveloper",
  18: "moderatorAlumni",
} as const;

/**
 * What someone's profile shows next to the name: "staff" and "partner" for Discord's own people and partners, "bravery",
 * "brilliance" and "balance" for the houses of HypeSquad, "earlySupporter" for those who had Nitro early.
 */
export type UserBadge = (typeof BADGES)[keyof typeof BADGES];

/** The background behind someone's name in lists. */
export interface Nameplate {
  /** Discord's name for the color, such as "berry" or "cobalt". */
  color: string;
  /** Where Discord keeps the picture, such as "nameplates/nameplates/twilight/". It does not say how to get a full address. */
  path: string;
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

  /** The badges of their profile. Discord does not tell bots who has Nitro or boosts a server. */
  get badges(): UserBadge[] {
    const flags = this.raw.public_flags ?? 0;
    return Object.entries(BADGES).filter(([bit]) => flags & (1 << Number(bit))).map(([, name]) => name);
  }

  /** The color of their profile, such as `0x439cfb`. Null if they chose none, and for users who were not fetched with `client.fetchUser()`. */
  get accentColor(): number | null {
    return this.raw.accent_color ?? null;
  }

  /** The background behind their name in lists. Null if there is none. */
  get nameplate(): Nameplate | null {
    const { palette, asset } = this.raw.collectibles?.nameplate ?? {};
    return palette && asset ? { color: palette, path: asset } : null;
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
