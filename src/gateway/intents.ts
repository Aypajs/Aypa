import { AypaError } from "../errors.js";

/** Gateway intents: which groups of events Discord sends to the bot. */
export const Intents = {
  guilds: 1 << 0,
  /** Privileged: must be enabled in the Discord developer portal. */
  guildMembers: 1 << 1,
  guildModeration: 1 << 2,
  guildExpressions: 1 << 3,
  guildIntegrations: 1 << 4,
  guildWebhooks: 1 << 5,
  guildInvites: 1 << 6,
  guildVoiceStates: 1 << 7,
  /** Privileged: must be enabled in the Discord developer portal. */
  guildPresences: 1 << 8,
  guildMessages: 1 << 9,
  guildMessageReactions: 1 << 10,
  guildMessageTyping: 1 << 11,
  directMessages: 1 << 12,
  directMessageReactions: 1 << 13,
  directMessageTyping: 1 << 14,
  /** Privileged: must be enabled in the Discord developer portal. */
  messageContent: 1 << 15,
  guildScheduledEvents: 1 << 16,
  autoModerationConfiguration: 1 << 20,
  autoModerationExecution: 1 << 21,
  guildMessagePolls: 1 << 24,
  directMessagePolls: 1 << 25,
} as const;

/** The name of a group of events. */
export type IntentName = keyof typeof Intents;

/** Turns intent names (or a ready-made bitfield) into the number Discord expects. */
export function resolveIntents(intents: readonly IntentName[] | number | undefined): number {
  if (typeof intents === "number") return intents;
  if (!Array.isArray(intents)) {
    throw new AypaError('The "intents" option is required, for example ["guilds", "guildMessages"]');
  }
  let bits = 0;
  for (const name of intents as readonly IntentName[]) {
    if (!Object.hasOwn(Intents, name)) {
      throw new AypaError(`Unknown intent "${name}". Valid intents: ${Object.keys(Intents).join(", ")}`);
    }
    bits |= Intents[name];
  }
  return bits;
}
