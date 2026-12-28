import type { RawCommandPermissions, RawIntegration } from "../types/index.js";

/** Another app or service that is connected to a server, such as a bot or Twitch. */
export interface Integration {
  /** The ID of the integration. */
  id: string;
  /** The ID of the server. */
  guildId: string;
  /** The name of the integration. */
  name: string;
  /** For example "discord" for bots, "twitch" or "youtube". */
  type: string;
  /** Whether it is turned on. */
  enabled: boolean;
  /** For bots, the ID of the app. */
  applicationId: string | null;
  /** The data exactly as Discord sent it. */
  raw: RawIntegration;
}

/** An integration that was removed. */
export interface DeletedIntegration {
  /** The ID of the integration. */
  id: string;
  /** The ID of the server. */
  guildId: string;
  /** For bots, the ID of the app. */
  applicationId: string | null;
}

/** Who may use one of the bot's commands in a server, because its admins changed that. */
export interface CommandPermissionsChange {
  /** The ID of the server. */
  guildId: string;
  /** Null if the change is for all of the bot's commands. */
  commandId: string | null;
  /** Everything that is set now. The server's own ID as a role stands for @everyone. */
  permissions: { id: string; type: "role" | "user" | "channel"; allowed: boolean }[];
}

const PERMISSION_TYPES = { 1: "role", 2: "user", 3: "channel" } as const;

export function readIntegration(raw: RawIntegration & { guild_id: string }): Integration {
  const { id, guild_id: guildId, name, type, enabled } = raw;
  return { id, guildId, name, type, enabled, applicationId: raw.application?.id ?? null, raw };
}

export function readCommandPermissions(raw: RawCommandPermissions): CommandPermissionsChange {
  return {
    guildId: raw.guild_id,
    commandId: raw.id === raw.application_id ? null : raw.id,
    permissions: raw.permissions.map(({ id, type, permission }) => ({ id, type: PERMISSION_TYPES[type], allowed: permission })),
  };
}
