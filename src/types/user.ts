export interface RawUser {
  id: string;
  username: string;
  /** "0" for accounts without one. */
  discriminator: string;
  /** The display name. */
  global_name: string | null;
  avatar: string | null;
  bot?: boolean;
  system?: boolean;
  banner?: string | null;
  accent_color?: number | null;
  public_flags?: number;
  avatar_decoration_data?: { asset: string; sku_id: string } | null;
  /** The background of their name in lists. The asset is a path. */
  collectibles?: { nameplate?: { sku_id?: string | null; asset: string; label: string; palette: string } | null } | null;
  /** The server whose tag they show. */
  primary_guild?: { identity_guild_id: string | null; identity_enabled: boolean | null; tag: string | null; badge: string | null } | null;
}

/** A member as sent alongside a user, for example with a message. */
export interface RawPartialMember {
  nick?: string | null;
  avatar?: string | null;
  /** Role IDs. */
  roles: string[];
  joined_at: string | null;
  banner?: string | null;
  avatar_decoration_data?: { asset: string; sku_id: string } | null;
  premium_since?: string | null;
  communication_disabled_until?: string | null;
  pending?: boolean;
  flags: number;
  deaf?: boolean;
  mute?: boolean;
}

export interface RawMember extends RawPartialMember {
  user: RawUser;
}

/** The member who triggered an interaction. */
export interface RawInteractionMember extends RawMember {
  /** Their permissions in the channel, as a bitfield. */
  permissions: string;
}

export interface RawRole {
  id: string;
  name: string;
  color: number;
  /** The second color makes a gradient, and the third a holographic style. */
  colors: { primary_color: number; secondary_color: number | null; tertiary_color: number | null };
  /** Shown separately in the member list. */
  hoist: boolean;
  icon?: string | null;
  unicode_emoji?: string | null;
  position: number;
  /** Permission bitfield. */
  permissions: string;
  managed: boolean;
  mentionable: boolean;
  flags: number;
  tags?: {
    bot_id?: string;
    integration_id?: string;
    subscription_listing_id?: string;
    /** Null when true, missing when false. */
    premium_subscriber?: null;
    available_for_purchase?: null;
    guild_connections?: null;
  };
}
