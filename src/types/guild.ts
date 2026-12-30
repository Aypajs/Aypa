import type { RawMember, RawRole, RawUser } from "./user.js";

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

/** Which fields are set depends on the rule's `trigger_type`. */
export interface RawAutoModTrigger {
  keyword_filter?: string[];
  regex_patterns?: string[];
  /** 1 profanity, 2 sexual content, 3 slurs. */
  presets?: number[];
  allow_list?: string[];
  mention_total_limit?: number;
  mention_raid_protection_enabled?: boolean;
}

export interface RawAutoModAction {
  /** 1 block the message, 2 send an alert, 3 time out, 4 block the member. */
  type: number;
  metadata?: { channel_id?: string; duration_seconds?: number; custom_message?: string | null };
}

export interface RawAutoModRule {
  id: string;
  guild_id: string;
  name: string;
  creator_id: string;
  /** 1 for messages, 2 for member profiles. */
  event_type: number;
  /** 1 keywords, 3 spam, 4 Discord's word lists, 5 mentions, 6 member profiles. */
  trigger_type: number;
  trigger_metadata: RawAutoModTrigger;
  actions: RawAutoModAction[];
  enabled: boolean;
  exempt_roles: string[];
  exempt_channels: string[];
}

export interface RawAutoModExecution {
  guild_id: string;
  action: RawAutoModAction;
  rule_id: string;
  rule_trigger_type: number;
  user_id: string;
  channel_id?: string;
  message_id?: string;
  alert_system_message_id?: string;
  content?: string;
  matched_keyword: string | null;
  matched_content?: string | null;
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

export interface RawStickerPack {
  id: string;
  name: string;
  description: string;
  stickers: RawSticker[];
  sku_id: string;
  cover_sticker_id?: string;
  banner_asset_id?: string;
}

export interface RawSound {
  sound_id: string;
  name: string;
  /** From 0 to 1. */
  volume: number;
  emoji_id: string | null;
  emoji_name: string | null;
  /** Missing for Discord's own sounds. */
  guild_id?: string;
  available: boolean;
  user?: RawUser;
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
  /** Null if nothing is paused and no raid was detected. */
  incidents_data?: RawIncidents | null;
}

export interface RawIncidents {
  invites_disabled_until: string | null;
  dms_disabled_until: string | null;
  dm_spam_detected_at?: string | null;
  raid_detected_at?: string | null;
}

export interface RawWelcomeScreen {
  description: string | null;
  welcome_channels: { channel_id: string; description: string; emoji_id: string | null; emoji_name: string | null }[];
}

export interface RawOnboarding {
  guild_id: string;
  prompts: RawOnboardingPrompt[];
  default_channel_ids: string[];
  enabled: boolean;
  /** 1 also counts the channels from questions as default channels. */
  mode: number;
}

export interface RawOnboardingPrompt {
  id: string;
  /** 0 buttons, 1 dropdown. */
  type: number;
  title: string;
  single_select: boolean;
  required: boolean;
  in_onboarding: boolean;
  options: {
    id: string;
    channel_ids: string[];
    role_ids: string[];
    emoji?: { id: string | null; name: string | null; animated?: boolean };
    title: string;
    description: string | null;
  }[];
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
  application_id?: string | null;
  /** The current and the largest size. */
  party?: { id?: string; size?: [current: number, max: number] };
  assets?: { large_image?: string; large_text?: string; small_image?: string; small_text?: string };
}

export interface RawPresence {
  user: { id: string };
  guild_id: string;
  status?: string;
  activities?: RawActivity[];
  client_status?: { desktop?: string; mobile?: string; web?: string };
}

/** Another app or service that is connected to a server. */
export interface RawIntegration {
  id: string;
  name: string;
  /** "discord" for bots, "twitch", "youtube" or "guild_subscription". */
  type: string;
  enabled: boolean;
  syncing?: boolean;
  role_id?: string;
  enable_emoticons?: boolean;
  /** 0 removes the role of people whose subscription ended, 1 kicks them. */
  expire_behavior?: number;
  expire_grace_period?: number;
  user?: RawUser;
  account: { id: string; name: string };
  synced_at?: string;
  subscriber_count?: number;
  revoked?: boolean;
  application?: { id: string; name: string; icon: string | null; description: string; bot?: RawUser };
  scopes?: string[];
}

/** Who can use a command in a server, set by its admins. */
export interface RawCommandPermissions {
  /** The command, or the app for all of its commands. */
  id: string;
  application_id: string;
  guild_id: string;
  /** 1 for a role, 2 for a user, 3 for a channel. */
  permissions: { id: string; type: 1 | 2 | 3; permission: boolean }[];
}

export interface RawJoinRequest {
  id: string;
  created_at: string;
  reviewed_at: string | null;
  application_status: "STARTED" | "SUBMITTED" | "REJECTED" | "APPROVED" | null;
  rejection_reason: string | null;
  guild_id: string;
  user_id: string;
  user?: RawUser | null;
  form_responses?: RawJoinRequestField[] | null;
  actioned_by_user?: RawUser | null;
}

/** A question of the server, with the answer. */
export interface RawJoinRequestField {
  /** TERMS, TEXT_INPUT, PARAGRAPH or MULTIPLE_CHOICE. */
  field_type: string;
  label?: string;
  description?: string;
  required?: boolean;
  /** The rules, for TERMS. */
  values?: string[];
  /** For MULTIPLE_CHOICE. The response is the place in this list. */
  choices?: string[];
  response?: string | number | boolean;
}

export interface RawGuildPreview {
  id: string;
  name: string;
  icon: string | null;
  splash: string | null;
  discovery_splash: string | null;
  emojis: RawEmoji[];
  features: string[];
  approximate_member_count: number;
  approximate_presence_count: number;
  description: string | null;
  stickers: RawSticker[];
}

export interface RawGuildWidget {
  id: string;
  name: string;
  instant_invite: string | null;
  channels: { id: string; name: string; position: number }[];
  members: { id: string; username: string; discriminator: string; avatar: string | null; status: string; avatar_url: string }[];
  presence_count: number;
}

export interface RawVoiceRegion {
  id: string;
  name: string;
  optimal: boolean;
  deprecated: boolean;
  custom: boolean;
}

export interface RawRecurrenceRule {
  start: string;
  end?: string | null;
  /** 0 yearly, 1 monthly, 2 weekly, 3 daily. */
  frequency: number;
  interval: number;
  /** 0 is Monday. */
  by_weekday?: number[] | null;
  by_n_weekday?: { n: number; day: number }[] | null;
  by_month?: number[] | null;
  by_month_day?: number[] | null;
  by_year_day?: number[] | null;
  count?: number | null;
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
  recurrence_rule?: RawRecurrenceRule | null;
  /** The dates that are different from the rule. */
  guild_scheduled_event_exceptions?: RawEventDate[];
}

/** One date of a repeating event that was moved or canceled. */
export interface RawEventDate {
  event_id: string;
  event_exception_id: string;
  scheduled_start_time: string | null;
  scheduled_end_time: string | null;
  is_canceled: boolean;
}

export interface RawInvite {
  code: string;
  guild?: { id: string; name: string; icon: string | null };
  channel?: { id: string; type: number; name?: string | null } | null;
  inviter?: RawUser;
  /** 1 for a stream, 2 for an Activity. */
  target_type?: number;
  target_user?: RawUser;
  target_application?: { id?: string; name?: string };
  expires_at?: string | null;
  approximate_member_count?: number;
  approximate_presence_count?: number;
  // Only for invites of a server the bot manages
  uses?: number;
  max_uses?: number;
  /** In seconds. */
  max_age?: number;
  temporary?: boolean;
  created_at?: string;
}

/** An Activity that is running. */
export interface RawRunningActivity {
  application_id: string;
  instance_id: string;
  launch_id: string;
  /** "gc" for a channel in a server, "pc" for direct messages and group chats. */
  location: { id: string; kind: string; channel_id: string; guild_id?: string | null };
  /** User IDs. */
  users: string[];
}

/** The app of a bot, as its owner sees it. */
export interface RawApp {
  id: string;
  name: string;
  icon: string | null;
  description: string;
  cover_image?: string;
  tags?: string[];
  flags?: number;
  bot_public?: boolean;
  owner?: RawUser;
  approximate_guild_count?: number;
  approximate_user_install_count?: number;
  custom_install_url?: string | null;
  /** "0" is for servers, and "1" for people. */
  integration_types_config?: Record<string, { oauth2_install_params?: { scopes: string[]; permissions: string } } | null>;
  terms_of_service_url?: string;
  privacy_policy_url?: string;
  interactions_endpoint_url?: string | null;
  event_webhooks_url?: string | null;
  /** 1 is off, 2 is on, and 3 was turned off by Discord. */
  event_webhooks_status?: number;
  event_webhooks_types?: string[];
}

export interface RawStageInstance {
  id: string;
  guild_id: string;
  channel_id: string;
  topic: string;
  privacy_level: number;
  guild_scheduled_event_id?: string | null;
}

export interface RawAuditLog {
  audit_log_entries: RawAuditLogEntry[];
  users: RawUser[];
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
