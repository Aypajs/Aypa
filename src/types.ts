/**
 * The data Discord sends and accepts, API version 10.
 * Received objects list the fields bots commonly need, so Discord may send more than is typed here.
 * https://docs.discord.com/developers/reference
 */

// Users and members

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
}

/** A member as sent alongside a user, for example with a message. */
export interface RawPartialMember {
  nick?: string | null;
  avatar?: string | null;
  /** Role IDs. */
  roles: string[];
  joined_at: string | null;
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

// Servers and channels

export interface RawEmoji {
  /** Null for unicode emoji. */
  id: string | null;
  name: string | null;
  animated?: boolean;
  roles?: string[];
  user?: RawUser;
  require_colons?: boolean;
  managed?: boolean;
  available?: boolean;
}

export interface RawSticker {
  id: string;
  name: string;
  description: string | null;
  tags: string;
  type: number;
  format_type: number;
  pack_id?: string;
  available?: boolean;
  guild_id?: string;
  user?: RawUser;
}

export interface RawPermissionOverwrite {
  id: string;
  /** 0 for a role, 1 for a member. */
  type: number;
  allow: string;
  deny: string;
}

export interface RawThreadMetadata {
  archived: boolean;
  auto_archive_duration: number;
  archive_timestamp: string;
  locked: boolean;
  invitable?: boolean;
  create_timestamp?: string | null;
}

export interface RawThreadMember {
  id?: string;
  user_id?: string;
  join_timestamp: string;
  flags: number;
  member?: RawPartialMember;
}

export interface RawForumTag {
  id: string;
  name: string;
  moderated: boolean;
  emoji_id: string | null;
  emoji_name: string | null;
}

/** Any channel or thread. Which fields are present depends on `type`. */
export interface RawChannel {
  id: string;
  /** 0 text, 1 DM, 2 voice, 4 category, 5 announcement, 10-12 threads, 13 stage, 15 forum, 16 media. */
  type: number;
  guild_id?: string;
  name?: string | null;
  topic?: string | null;
  position?: number;
  parent_id?: string | null;
  nsfw?: boolean;
  permission_overwrites?: RawPermissionOverwrite[];
  last_message_id?: string | null;
  last_pin_timestamp?: string | null;
  /** Slow mode, in seconds. */
  rate_limit_per_user?: number;
  flags?: number;
  // Voice and stage channels
  bitrate?: number;
  user_limit?: number;
  rtc_region?: string | null;
  video_quality_mode?: number;
  // Direct messages
  recipients?: RawUser[];
  // Threads
  owner_id?: string;
  thread_metadata?: RawThreadMetadata;
  member?: RawThreadMember;
  message_count?: number;
  member_count?: number;
  total_message_sent?: number;
  applied_tags?: string[];
  // Forums
  available_tags?: RawForumTag[];
  default_auto_archive_duration?: number;
  default_thread_rate_limit_per_user?: number;
  default_reaction_emoji?: { emoji_id: string | null; emoji_name: string | null } | null;
  default_sort_order?: number | null;
  default_forum_layout?: number;
}

export interface RawGuild {
  id: string;
  name: string;
  icon: string | null;
  splash: string | null;
  discovery_splash: string | null;
  banner: string | null;
  description: string | null;
  owner_id: string;
  features: string[];
  roles: RawRole[];
  emojis: RawEmoji[];
  stickers?: RawSticker[];
  afk_channel_id: string | null;
  afk_timeout: number;
  system_channel_id: string | null;
  system_channel_flags: number;
  rules_channel_id: string | null;
  public_updates_channel_id: string | null;
  safety_alerts_channel_id: string | null;
  widget_enabled?: boolean;
  widget_channel_id?: string | null;
  verification_level: number;
  default_message_notifications: number;
  explicit_content_filter: number;
  mfa_level: number;
  nsfw_level: number;
  application_id: string | null;
  max_members?: number;
  max_presences?: number | null;
  vanity_url_code: string | null;
  premium_tier: number;
  premium_subscription_count?: number;
  premium_progress_bar_enabled: boolean;
  preferred_locale: string;
}

export interface RawVoiceState {
  guild_id?: string;
  /** Null when the user left. */
  channel_id: string | null;
  user_id: string;
  member?: RawMember;
  session_id: string;
  deaf: boolean;
  mute: boolean;
  self_deaf: boolean;
  self_mute: boolean;
  self_stream?: boolean;
  self_video: boolean;
  suppress: boolean;
  request_to_speak_timestamp: string | null;
}

export interface RawActivity {
  name: string;
  /** 0 playing, 1 streaming, 2 listening, 3 watching, 4 custom, 5 competing. */
  type: number;
  url?: string | null;
  state?: string | null;
  details?: string | null;
  created_at: number;
  timestamps?: { start?: number; end?: number };
}

export interface RawPresence {
  user: { id: string };
  guild_id: string;
  status?: string;
  activities?: RawActivity[];
  client_status?: { desktop?: string; mobile?: string; web?: string };
}

export interface RawScheduledEvent {
  id: string;
  guild_id: string;
  channel_id: string | null;
  creator_id?: string | null;
  creator?: RawUser;
  name: string;
  description?: string | null;
  scheduled_start_time: string;
  scheduled_end_time: string | null;
  /** 1 scheduled, 2 active, 3 completed, 4 canceled. */
  status: number;
  /** 1 stage, 2 voice, 3 external. */
  entity_type: number;
  entity_id: string | null;
  entity_metadata: { location?: string } | null;
  user_count?: number;
  image?: string | null;
}

export interface RawStageInstance {
  id: string;
  guild_id: string;
  channel_id: string;
  topic: string;
  privacy_level: number;
  guild_scheduled_event_id?: string | null;
}

export interface RawAuditLogEntry {
  id: string;
  target_id: string | null;
  user_id: string | null;
  action_type: number;
  reason?: string;
  changes?: { key: string; new_value?: unknown; old_value?: unknown }[];
  options?: unknown;
}

// Messages

export interface RawEmbed {
  title?: string;
  description?: string;
  url?: string;
  /** ISO 8601 date. */
  timestamp?: string;
  /** For example `0x5865f2`. */
  color?: number;
  footer?: { text: string; icon_url?: string };
  image?: { url: string; width?: number; height?: number };
  thumbnail?: { url: string; width?: number; height?: number };
  author?: { name: string; url?: string; icon_url?: string };
  fields?: { name: string; value: string; inline?: boolean }[];
  /** Only on received embeds. */
  video?: { url?: string; width?: number; height?: number };
  /** Only on received embeds. */
  provider?: { name?: string; url?: string };
}

export interface RawAttachment {
  id: string;
  filename: string;
  title?: string;
  description?: string;
  content_type?: string;
  /** In bytes. */
  size: number;
  url: string;
  proxy_url: string;
  width?: number | null;
  height?: number | null;
  ephemeral?: boolean;
  duration_secs?: number;
  waveform?: string;
  flags?: number;
}

export interface RawReaction {
  count: number;
  count_details: { burst: number; normal: number };
  me: boolean;
  me_burst: boolean;
  emoji: RawEmoji;
  burst_colors: string[];
}

export interface RawPoll {
  question: { text?: string };
  answers: { answer_id: number; poll_media: { text?: string; emoji?: RawEmoji } }[];
  expiry: string | null;
  allow_multiselect: boolean;
  layout_type: number;
  results?: {
    is_finalized: boolean;
    answer_counts: { id: number; count: number; me_voted: boolean }[];
  };
}

export interface RawMessageReference {
  type?: number;
  message_id?: string;
  channel_id?: string;
  guild_id?: string;
}

export interface RawMessage {
  id: string;
  channel_id: string;
  /** Only in gateway events, for messages in a server. */
  guild_id?: string;
  /** Only in gateway events, for messages in a server. */
  member?: RawPartialMember;
  author: RawUser;
  content: string;
  timestamp: string;
  edited_timestamp: string | null;
  tts: boolean;
  mention_everyone: boolean;
  mentions: RawUser[];
  mention_roles: string[];
  attachments: RawAttachment[];
  embeds: RawEmbed[];
  components?: RawMessageComponent[];
  reactions?: RawReaction[];
  sticker_items?: { id: string; name: string; format_type: number }[];
  poll?: RawPoll;
  pinned: boolean;
  webhook_id?: string;
  /** 0 for a normal message, 19 for a reply. */
  type: number;
  application_id?: string;
  flags?: number;
  message_reference?: RawMessageReference;
  /** The message this one replies to. Null if it was deleted. */
  referenced_message?: RawMessage | null;
  thread?: RawChannel;
  position?: number;
}

/** The body for sending or editing a message. */
export interface RawMessageBody {
  content?: string;
  embeds?: RawEmbed[];
  components?: RawMessageComponent[];
  flags?: number;
  allowed_mentions?: RawAllowedMentions;
  message_reference?: { message_id: string };
  attachments?: { id: number; filename: string }[];
}

export interface RawAllowedMentions {
  parse?: ("everyone" | "roles" | "users")[];
  roles?: string[];
  users?: string[];
  replied_user?: boolean;
}

// Components

export interface RawComponentEmoji {
  id?: string;
  name?: string;
  animated?: boolean;
}

export interface RawButton {
  type: 2;
  id?: number;
  /** 1 primary, 2 secondary, 3 success, 4 danger, 5 link, 6 premium. */
  style: 1 | 2 | 3 | 4 | 5 | 6;
  custom_id?: string;
  url?: string;
  sku_id?: string;
  label?: string;
  emoji?: RawComponentEmoji;
  disabled?: boolean;
}

export interface RawSelectOption {
  label: string;
  value: string;
  description?: string;
  emoji?: RawComponentEmoji;
  default?: boolean;
}

export interface RawSelect {
  /** 3 your own options, 5 users, 6 roles, 7 users and roles, 8 channels. */
  type: 3 | 5 | 6 | 7 | 8;
  id?: number;
  custom_id: string;
  /** Required for type 3. */
  options?: RawSelectOption[];
  /** Only for type 8. */
  channel_types?: number[];
  /** Only for types 5 to 8. */
  default_values?: { id: string; type: "user" | "role" | "channel" }[];
  placeholder?: string;
  min_values?: number;
  max_values?: number;
  disabled?: boolean;
}

export interface RawTextInput {
  type: 4;
  id?: number;
  custom_id: string;
  /** 1 for one line, 2 for a large box. */
  style: 1 | 2;
  required?: boolean;
  placeholder?: string;
  value?: string;
  min_length?: number;
  max_length?: number;
}

export interface RawActionRow {
  type: 1;
  id?: number;
  components: (RawButton | RawSelect)[];
}

interface RawMedia {
  url: string;
}

export interface RawTextDisplay {
  type: 10;
  id?: number;
  content: string;
}

export interface RawThumbnail {
  type: 11;
  id?: number;
  media: RawMedia;
  description?: string | null;
  spoiler?: boolean;
}

export interface RawSection {
  type: 9;
  id?: number;
  components: RawTextDisplay[];
  accessory: RawButton | RawThumbnail;
}

export interface RawMediaGallery {
  type: 12;
  id?: number;
  items: { media: RawMedia; description?: string | null; spoiler?: boolean }[];
}

export interface RawFile {
  type: 13;
  id?: number;
  file: RawMedia;
  spoiler?: boolean;
}

export interface RawSeparator {
  type: 14;
  id?: number;
  divider?: boolean;
  spacing?: 1 | 2;
}

export interface RawContainer {
  type: 17;
  id?: number;
  components: (RawActionRow | RawTextDisplay | RawSection | RawMediaGallery | RawFile | RawSeparator)[];
  accent_color?: number | null;
  spoiler?: boolean;
}

/** Anything that can be at the top level of a message. All but rows need the components flag (`1 << 15`). */
export type RawMessageComponent =
  | RawActionRow
  | RawTextDisplay
  | RawSection
  | RawMediaGallery
  | RawFile
  | RawSeparator
  | RawContainer;

/** The body for opening a form. */
export interface RawModal {
  custom_id: string;
  title: string;
  components: { type: 18; label: string; description?: string; component: RawTextInput }[];
}

// Interactions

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
  context?: number;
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

// Gateway

/** An event Aypa has no exact type for yet. See Discord's documentation for its fields. */
export type UntypedEvent = Record<string, unknown>;

interface RawReactionTarget {
  channel_id: string;
  message_id: string;
  guild_id?: string;
}

/** What each gateway event contains, by event name. */
export interface GatewayEvents {
  READY: {
    v: number;
    user: RawUser;
    guilds: { id: string; unavailable: boolean }[];
    session_id: string;
    resume_gateway_url: string;
    shard?: [id: number, count: number];
    application: { id: string; flags: number };
  };
  RESUMED: unknown;

  GUILD_CREATE: RawGuild & {
    joined_at: string;
    large: boolean;
    unavailable?: boolean;
    member_count: number;
    voice_states: Omit<RawVoiceState, "guild_id">[];
    members: RawMember[];
    channels: RawChannel[];
    threads: RawChannel[];
    presences: Omit<RawPresence, "guild_id">[];
    stage_instances: RawStageInstance[];
    guild_scheduled_events: RawScheduledEvent[];
  };
  GUILD_UPDATE: RawGuild;
  /** `unavailable` is set during a Discord outage, and missing when the bot was removed. */
  GUILD_DELETE: { id: string; unavailable?: boolean };
  GUILD_AUDIT_LOG_ENTRY_CREATE: RawAuditLogEntry & { guild_id: string };
  GUILD_BAN_ADD: { guild_id: string; user: RawUser };
  GUILD_BAN_REMOVE: { guild_id: string; user: RawUser };
  GUILD_EMOJIS_UPDATE: { guild_id: string; emojis: RawEmoji[] };
  GUILD_STICKERS_UPDATE: { guild_id: string; stickers: RawSticker[] };
  GUILD_INTEGRATIONS_UPDATE: { guild_id: string };

  GUILD_MEMBER_ADD: RawMember & { guild_id: string };
  GUILD_MEMBER_REMOVE: { guild_id: string; user: RawUser };
  GUILD_MEMBER_UPDATE: Partial<RawMember> & { guild_id: string; user: RawUser; roles: string[]; joined_at: string | null };
  GUILD_MEMBERS_CHUNK: {
    guild_id: string;
    members: RawMember[];
    chunk_index: number;
    chunk_count: number;
    not_found?: unknown[];
    nonce?: string;
  };

  GUILD_ROLE_CREATE: { guild_id: string; role: RawRole };
  GUILD_ROLE_UPDATE: { guild_id: string; role: RawRole };
  GUILD_ROLE_DELETE: { guild_id: string; role_id: string };

  GUILD_SCHEDULED_EVENT_CREATE: RawScheduledEvent;
  GUILD_SCHEDULED_EVENT_UPDATE: RawScheduledEvent;
  GUILD_SCHEDULED_EVENT_DELETE: RawScheduledEvent;
  GUILD_SCHEDULED_EVENT_USER_ADD: { guild_scheduled_event_id: string; user_id: string; guild_id: string };
  GUILD_SCHEDULED_EVENT_USER_REMOVE: { guild_scheduled_event_id: string; user_id: string; guild_id: string };

  CHANNEL_CREATE: RawChannel;
  CHANNEL_UPDATE: RawChannel;
  CHANNEL_DELETE: RawChannel;
  CHANNEL_PINS_UPDATE: { guild_id?: string; channel_id: string; last_pin_timestamp?: string | null };

  THREAD_CREATE: RawChannel & { newly_created?: boolean };
  THREAD_UPDATE: RawChannel;
  THREAD_DELETE: { id: string; guild_id: string; parent_id: string; type: number };
  THREAD_LIST_SYNC: { guild_id: string; channel_ids?: string[]; threads: RawChannel[]; members: RawThreadMember[] };
  THREAD_MEMBER_UPDATE: RawThreadMember & { guild_id: string };
  THREAD_MEMBERS_UPDATE: {
    id: string;
    guild_id: string;
    member_count: number;
    added_members?: RawThreadMember[];
    removed_member_ids?: string[];
  };

  MESSAGE_CREATE: RawMessage;
  MESSAGE_UPDATE: RawMessage;
  MESSAGE_DELETE: { id: string; channel_id: string; guild_id?: string };
  MESSAGE_DELETE_BULK: { ids: string[]; channel_id: string; guild_id?: string };
  MESSAGE_REACTION_ADD: RawReactionTarget & {
    user_id: string;
    member?: RawMember;
    emoji: RawEmoji;
    message_author_id?: string;
    burst: boolean;
  };
  MESSAGE_REACTION_REMOVE: RawReactionTarget & { user_id: string; emoji: RawEmoji; burst: boolean };
  MESSAGE_REACTION_REMOVE_ALL: RawReactionTarget;
  MESSAGE_REACTION_REMOVE_EMOJI: RawReactionTarget & { emoji: RawEmoji };
  MESSAGE_POLL_VOTE_ADD: RawReactionTarget & { user_id: string; answer_id: number };
  MESSAGE_POLL_VOTE_REMOVE: RawReactionTarget & { user_id: string; answer_id: number };

  INTERACTION_CREATE: RawInteraction;
  INVITE_CREATE: {
    channel_id: string;
    guild_id?: string;
    code: string;
    created_at: string;
    inviter?: RawUser;
    max_age: number;
    max_uses: number;
    temporary: boolean;
    uses: number;
  };
  INVITE_DELETE: { channel_id: string; guild_id?: string; code: string };

  PRESENCE_UPDATE: RawPresence;
  TYPING_START: { channel_id: string; guild_id?: string; user_id: string; timestamp: number; member?: RawMember };
  USER_UPDATE: RawUser;
  VOICE_STATE_UPDATE: RawVoiceState;
  VOICE_SERVER_UPDATE: { token: string; guild_id: string; endpoint: string | null };
  STAGE_INSTANCE_CREATE: RawStageInstance;
  STAGE_INSTANCE_UPDATE: RawStageInstance;
  STAGE_INSTANCE_DELETE: RawStageInstance;
  WEBHOOKS_UPDATE: { guild_id: string; channel_id: string };

  APPLICATION_COMMAND_PERMISSIONS_UPDATE: UntypedEvent;
  AUTO_MODERATION_ACTION_EXECUTION: UntypedEvent;
  AUTO_MODERATION_RULE_CREATE: UntypedEvent;
  AUTO_MODERATION_RULE_DELETE: UntypedEvent;
  AUTO_MODERATION_RULE_UPDATE: UntypedEvent;
  CHANNEL_INFO: UntypedEvent;
  ENTITLEMENT_CREATE: UntypedEvent;
  ENTITLEMENT_DELETE: UntypedEvent;
  ENTITLEMENT_UPDATE: UntypedEvent;
  GUILD_SOUNDBOARD_SOUND_CREATE: UntypedEvent;
  GUILD_SOUNDBOARD_SOUND_DELETE: UntypedEvent;
  GUILD_SOUNDBOARD_SOUND_UPDATE: UntypedEvent;
  GUILD_SOUNDBOARD_SOUNDS_UPDATE: UntypedEvent;
  INTEGRATION_CREATE: UntypedEvent;
  INTEGRATION_DELETE: UntypedEvent;
  INTEGRATION_UPDATE: UntypedEvent;
  RATE_LIMITED: UntypedEvent;
  SOUNDBOARD_SOUNDS: UntypedEvent;
  SUBSCRIPTION_CREATE: UntypedEvent;
  SUBSCRIPTION_DELETE: UntypedEvent;
  SUBSCRIPTION_UPDATE: UntypedEvent;
  VOICE_CHANNEL_EFFECT_SEND: UntypedEvent;
  VOICE_CHANNEL_START_TIME_UPDATE: UntypedEvent;
  VOICE_CHANNEL_STATUS_UPDATE: UntypedEvent;
}

/** An event from Discord's gateway. Check `t` to narrow the type of `d`. */
export type GatewayPacket = {
  [K in keyof GatewayEvents]: { op: 0; t: K; s: number; d: GatewayEvents[K] };
}[keyof GatewayEvents];
