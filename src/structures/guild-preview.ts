import type { RawGuildPreview, RawGuildWidget, RawVoiceRegion } from "../types/index.js";

/** What everyone can see about a public server. */
export interface GuildPreview {
  /** The ID of the server. */
  id: string;
  /** The name of the server. */
  name: string;
  /** The description of the server. */
  description: string | null;
  /** The link to the icon. Null if there is none. */
  iconURL: string | null;
  /** Approximate. */
  memberCount: number;
  /** Approximate. */
  onlineCount: number;
  /** The data exactly as Discord sent it. */
  raw: RawGuildPreview;
}

/** The box about a server that can be shown on websites. */
export interface Widget {
  /** The ID of the server. */
  guildId: string;
  /** The name of the server. */
  name: string;
  /** Null if the widget has no channel to invite to. */
  inviteURL: string | null;
  /** How many members are online. */
  onlineCount: number;
  /** Up to 100 people who are online. Discord hides their real IDs. */
  members: { name: string; avatarURL: string; status: string }[];
  /** The voice channels everyone can see. */
  channels: { id: string; name: string }[];
}

/** Whether the server has a widget, and what it invites to. */
export interface WidgetSettings {
  /** Whether it is turned on. */
  enabled: boolean;
  /** Where the widget invites people to. Null for no invite. */
  channelId: string | null;
}

/** A place where Discord can run a voice channel. */
export interface VoiceRegion {
  /** For the `voiceRegion` option of a channel. */
  id: string;
  /** The name of the region. */
  name: string;
  /** Whether it is the closest to the bot. */
  optimal: boolean;
  /** Avoid these. */
  deprecated: boolean;
}

export function iconOf(id: string, icon: string | null): string | null {
  return icon && `https://cdn.discordapp.com/icons/${id}/${icon}.${icon.startsWith("a_") ? "gif" : "png"}`;
}

export function readPreview(raw: RawGuildPreview): GuildPreview {
  return {
    id: raw.id,
    name: raw.name,
    description: raw.description,
    iconURL: iconOf(raw.id, raw.icon),
    memberCount: raw.approximate_member_count,
    onlineCount: raw.approximate_presence_count,
    raw,
  };
}

export function readWidget(raw: RawGuildWidget): Widget {
  return {
    guildId: raw.id,
    name: raw.name,
    inviteURL: raw.instant_invite,
    onlineCount: raw.presence_count,
    members: raw.members.map(({ username, avatar_url, status }) => ({ name: username, avatarURL: avatar_url, status })),
    channels: raw.channels.map(({ id, name }) => ({ id, name })),
  };
}

export function readRegion({ id, name, optimal, deprecated }: RawVoiceRegion): VoiceRegion {
  return { id, name, optimal, deprecated };
}
