import type { RawAuditLogEntry } from "../types/index.js";
import { createdAt } from "./snowflake.js";
import type { User } from "./user.js";

/** What a server's audit log keeps track of, with Discord's numbers. */
export const AuditLogActions = {
  guildUpdate: 1,
  channelCreate: 10,
  channelUpdate: 11,
  channelDelete: 12,
  channelOverwriteCreate: 13,
  channelOverwriteUpdate: 14,
  channelOverwriteDelete: 15,
  channelPositionUpdate: 16,
  memberKick: 20,
  memberPrune: 21,
  memberBanAdd: 22,
  memberBanRemove: 23,
  memberUpdate: 24,
  memberRoleUpdate: 25,
  memberMove: 26,
  memberDisconnect: 27,
  botAdd: 28,
  roleCreate: 30,
  roleUpdate: 31,
  roleDelete: 32,
  rolePositionUpdate: 33,
  inviteCreate: 40,
  inviteUpdate: 41,
  inviteDelete: 42,
  webhookCreate: 50,
  webhookUpdate: 51,
  webhookDelete: 52,
  emojiCreate: 60,
  emojiUpdate: 61,
  emojiDelete: 62,
  messageDelete: 72,
  messageBulkDelete: 73,
  messagePin: 74,
  messageUnpin: 75,
  integrationCreate: 80,
  integrationUpdate: 81,
  integrationDelete: 82,
  stageInstanceCreate: 83,
  stageInstanceUpdate: 84,
  stageInstanceDelete: 85,
  stickerCreate: 90,
  stickerUpdate: 91,
  stickerDelete: 92,
  guildScheduledEventCreate: 100,
  guildScheduledEventUpdate: 101,
  guildScheduledEventDelete: 102,
  threadCreate: 110,
  threadUpdate: 111,
  threadDelete: 112,
  applicationCommandPermissionUpdate: 121,
  soundboardSoundCreate: 130,
  soundboardSoundUpdate: 131,
  soundboardSoundDelete: 132,
  autoModerationRuleCreate: 140,
  autoModerationRuleUpdate: 141,
  autoModerationRuleDelete: 142,
  autoModerationBlockMessage: 143,
  autoModerationFlagToChannel: 144,
  autoModerationUserCommunicationDisabled: 145,
  autoModerationQuarantineUser: 146,
  creatorMonetizationRequestCreated: 150,
  creatorMonetizationTermsAccepted: 151,
  onboardingPromptCreate: 163,
  onboardingPromptUpdate: 164,
  onboardingPromptDelete: 165,
  onboardingCreate: 166,
  onboardingUpdate: 167,
  homeSettingsCreate: 190,
  homeSettingsUpdate: 191,
  voiceChannelStatusCreate: 192,
  voiceChannelStatusDelete: 193,
} as const;

/** The name of something that the audit log keeps. */
export type AuditLogAction = keyof typeof AuditLogActions;

const NAMES = new Map(Object.entries(AuditLogActions).map(([name, number]) => [number as number, name as AuditLogAction]));

export interface FetchAuditLogOptions {
  /** Only entries for this action. */
  action?: AuditLogAction;
  /** Only what this user did. */
  userId?: string;
  /** From 1 to 100. Default: 50. */
  limit?: number;
  /** Only entries before this entry ID. */
  before?: string;
  /** Only entries after this entry ID. These come oldest first. */
  after?: string;
}

/** Something that was done in a server, and by whom. */
export class AuditLogEntry {
  constructor(
    /** The ID of the server. */
    readonly guildId: string,
    /** The data exactly as Discord sent it. */
    readonly raw: RawAuditLogEntry,
    /** Who did it. Null in the `auditLogEntry` event, which only has the `userId`. */
    readonly user: User | null = null,
  ) {}

  /** The ID of the entry. */
  get id(): string {
    return this.raw.id;
  }

  /** Null if Aypa does not know this action yet. The number is in `raw.action_type`. */
  get action(): AuditLogAction | null {
    return NAMES.get(this.raw.action_type) ?? null;
  }

  /** The ID of who did it. */
  get userId(): string | null {
    return this.raw.user_id;
  }

  /** The user, channel, role or other thing it was done to. */
  get targetId(): string | null {
    return this.raw.target_id;
  }

  /** The reason that was given. Null if there was none. */
  get reason(): string | null {
    return this.raw.reason ?? null;
  }

  /** What changed, with Discord's own names for the settings. */
  get changes(): { key: string; old: unknown; new: unknown }[] {
    return (this.raw.changes ?? []).map((change) => ({ key: change.key, old: change.old_value, new: change.new_value }));
  }

  /** When it was made. */
  get createdAt(): Date {
    return createdAt(this.id);
  }
}
