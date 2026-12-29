import type { RawEntitlement, RawSubscription } from "./shop.js";
import type { RawChannel, RawThreadMember } from "./channel.js";
import type {
  RawAuditLogEntry,
  RawAutoModExecution,
  RawAutoModRule,
  RawCommandPermissions,
  RawEmoji,
  RawGuild,
  RawIntegration,
  RawPresence,
  RawScheduledEvent,
  RawSound,
  RawStageInstance,
  RawSticker,
  RawVoiceState,
} from "./guild.js";
import type { RawInteraction } from "./interaction.js";
import type { RawMessage } from "./message.js";
import type { RawMember, RawRole, RawUser } from "./user.js";

/** @deprecated All events have exact types now. */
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
    /** Only if they were asked for. */
    presences?: Omit<RawPresence, "guild_id">[];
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
    target_type?: number;
    target_user?: RawUser;
    target_application?: { id?: string; name?: string };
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

  APPLICATION_COMMAND_PERMISSIONS_UPDATE: RawCommandPermissions;
  AUTO_MODERATION_ACTION_EXECUTION: RawAutoModExecution;
  AUTO_MODERATION_RULE_CREATE: RawAutoModRule;
  AUTO_MODERATION_RULE_DELETE: RawAutoModRule;
  AUTO_MODERATION_RULE_UPDATE: RawAutoModRule;
  CHANNEL_INFO: {
    guild_id: string;
    /** Times are in seconds. */
    channels: { id: string; status?: string | null; voice_start_time?: number | null }[];
  };
  ENTITLEMENT_CREATE: RawEntitlement;
  ENTITLEMENT_DELETE: RawEntitlement;
  ENTITLEMENT_UPDATE: RawEntitlement;
  GUILD_SOUNDBOARD_SOUND_CREATE: RawSound;
  GUILD_SOUNDBOARD_SOUND_DELETE: { sound_id: string; guild_id: string };
  GUILD_SOUNDBOARD_SOUND_UPDATE: RawSound;
  GUILD_SOUNDBOARD_SOUNDS_UPDATE: { soundboard_sounds: RawSound[]; guild_id: string };
  INTEGRATION_CREATE: RawIntegration & { guild_id: string };
  INTEGRATION_DELETE: { id: string; guild_id: string; application_id?: string };
  INTEGRATION_UPDATE: RawIntegration & { guild_id: string };
  /** A request over the connection came too early. `retry_after` is in seconds. */
  RATE_LIMITED: { opcode: number; retry_after: number; meta?: { guild_id: string; nonce?: string } };
  SOUNDBOARD_SOUNDS: { soundboard_sounds: RawSound[]; guild_id: string };
  SUBSCRIPTION_CREATE: RawSubscription;
  SUBSCRIPTION_DELETE: RawSubscription;
  SUBSCRIPTION_UPDATE: RawSubscription;
  VOICE_CHANNEL_EFFECT_SEND: {
    channel_id: string;
    guild_id: string;
    user_id: string;
    emoji?: RawEmoji | null;
    animation_type?: number | null;
    animation_id?: number;
    /** A number for Discord's own sounds. */
    sound_id?: string | number;
    /** From 0 to 1. */
    sound_volume?: number;
  };
  /** The time is in seconds. */
  VOICE_CHANNEL_START_TIME_UPDATE: { id: string; guild_id: string; voice_start_time?: number | null };
  VOICE_CHANNEL_STATUS_UPDATE: { id: string; guild_id: string; status: string | null };
}

/** An event from Discord's gateway. Check `t` to narrow the type of `d`. */
export type GatewayPacket = {
  [K in keyof GatewayEvents]: { op: 0; t: K; s: number; d: GatewayEvents[K] };
}[keyof GatewayEvents];
