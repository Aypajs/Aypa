import type { RawEntitlement } from "./shop.js";
import type { RawThreadMetadata } from "./channel.js";
import type { RawAttachment, RawMessage } from "./message.js";
import type { RawInteractionMember, RawPartialMember, RawRole, RawUser } from "./user.js";

export interface RawResolvedChannel {
  id: string;
  type: number;
  name?: string | null;
  /** The user's permissions in the channel, as a bitfield. */
  permissions: string;
  parent_id?: string | null;
  thread_metadata?: RawThreadMetadata | null;
}

/** The full objects behind the IDs in an interaction, by ID. */
export interface RawResolved {
  users?: Record<string, RawUser>;
  members?: Record<string, Omit<RawPartialMember, "deaf" | "mute"> & { permissions: string }>;
  roles?: Record<string, RawRole>;
  channels?: Record<string, RawResolvedChannel>;
  messages?: Record<string, RawMessage>;
  attachments?: Record<string, RawAttachment>;
}

export interface RawCommandOption {
  name: string;
  /** 1 and 2 are subcommands and groups, which have `options` instead of a `value`. */
  type: number;
  value?: string | number | boolean;
  options?: RawCommandOption[];
  /** Set on the option being typed in during autocomplete. */
  focused?: boolean;
}

export interface RawCommandData {
  id: string;
  name: string;
  /** 1 slash command, 2 user command, 3 message command, 4 activity. */
  type: number;
  options?: RawCommandOption[];
  resolved?: RawResolved;
  guild_id?: string;
  /** The user or message a type 2 or 3 command was used on. */
  target_id?: string;
}

export interface RawComponentData {
  custom_id: string;
  component_type: number;
  /** Only for select menus. */
  values?: string[];
  resolved?: RawResolved;
}

/** A field the user filled in. Which value is set depends on `type`. */
export interface RawSubmittedField {
  type: number;
  id: number;
  custom_id: string;
  value?: string | number | boolean | null;
  values?: string[];
}

export interface RawModalData {
  custom_id: string;
  /** Labels have one `component`, rows have a list of `components`. */
  components: { type: number; id: number; component?: RawSubmittedField; components?: RawSubmittedField[] }[];
  resolved?: RawResolved;
}

interface RawInteractionBase {
  id: string;
  application_id: string;
  token: string;
  guild_id?: string;
  channel?: { id: string; type: number; name?: string | null };
  channel_id?: string;
  /** Set in servers. */
  member?: RawInteractionMember;
  /** Set in direct messages. */
  user?: RawUser;
  locale: string;
  guild_locale?: string;
  app_permissions: string;
  /** How large a file can be here, in bytes. */
  attachment_size_limit?: number;
  /** What the person or the server bought from the bot. */
  entitlements?: RawEntitlement[];
  /** 0 in a server, 1 in the bot's direct messages, 2 in other direct messages and group chats. */
  context?: number;
  /** Who installed the bot for this command, by kind: "0" has the server's ID, "1" the user's ID. */
  authorizing_integration_owners?: Record<string, string>;
}

export interface RawCommandInteraction extends RawInteractionBase {
  type: 2;
  data: RawCommandData;
}

export interface RawComponentInteraction extends RawInteractionBase {
  type: 3;
  data: RawComponentData;
  message: RawMessage;
}

export interface RawAutocompleteInteraction extends RawInteractionBase {
  type: 4;
  data: RawCommandData;
}

export interface RawModalInteraction extends RawInteractionBase {
  type: 5;
  data: RawModalData;
  /** The message with the button that opened the form, if there was one. */
  message?: RawMessage;
}

export type RawInteraction =
  | RawCommandInteraction
  | RawComponentInteraction
  | RawAutocompleteInteraction
  | RawModalInteraction;
