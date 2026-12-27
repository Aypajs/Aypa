import type { Client } from "../client.js";
import { AypaError } from "../errors.js";
import type { RawAutoModAction, RawAutoModExecution, RawAutoModRule, RawAutoModTrigger } from "../types/index.js";

const TRIGGERS = { keywords: 1, spam: 3, presets: 4, mentions: 5, profile: 6 } as const;
const PRESETS = { profanity: 1, sexual: 2, slurs: 3 } as const;
const ACTIONS = { block: 1, alert: 2, timeout: 3, blockMember: 4 } as const;

/**
 * What a rule looks for: words in messages, spam, Discord's own word lists, messages with many
 * mentions, or words in member profiles.
 */
export type AutoModTrigger = keyof typeof TRIGGERS;
/** A word list that Discord keeps up to date. */
export type AutoModPreset = keyof typeof PRESETS;

export interface EditAutoModRuleOptions {
  /** The name of the rule. */
  name?: string;
  /** For "keywords" and "profile". Use * for any text: "cat*" also finds "cats". Up to 1000. */
  keywords?: readonly string[];
  /** For "keywords" and "profile": regular expressions in Rust's format, up to 10. */
  patterns?: readonly string[];
  /** For "keywords", "profile" and "presets": words that are fine. */
  allow?: readonly string[];
  /** For "presets": Discord's word lists to use. */
  presets?: readonly AutoModPreset[];
  /** For "mentions": the most users and roles a message can mention, up to 50. */
  mentionLimit?: number;
  /** For "mentions": also detect many accounts mentioning at once. */
  raidProtection?: boolean;
  /**
   * Stops the message from being posted. Use a text to tell the author why. For "profile", stops the
   * member from talking and reacting until they change their profile. Default: true.
   */
  block?: boolean | string;
  /** Posts what was found in this channel, for moderators. Null turns it off. */
  alertChannelId?: string | null;
  /** For "keywords" and "mentions": times the author out, for up to 4 weeks. Null turns it off. */
  timeoutMinutes?: number | null;
  /** Default: true. */
  enabled?: boolean;
  /** IDs of roles the rule ignores, up to 20. */
  exemptRoleIds?: readonly string[];
  /** IDs of channels the rule ignores, up to 50. */
  exemptChannelIds?: readonly string[];
  /** Shown in the server's audit log. */
  reason?: string;
}

export interface AutoModRuleOptions extends EditAutoModRuleOptions {
  /** The name of the rule. */
  name: string;
  /** Cannot be changed later. */
  trigger: AutoModTrigger;
}

/** Something an AutoMod rule did. */
export interface AutoModAction {
  /** The ID of the server. */
  guildId: string;
  /** The ID of the rule. */
  ruleId: string;
  /** Whose message or profile it was. */
  userId: string;
  /** What the rule did. "blockMember" is for profiles. Null if Aypa does not know this action yet. */
  type: keyof typeof ACTIONS | null;
  /** Null if Aypa does not know this trigger yet. */
  trigger: AutoModTrigger | null;
  /** Null for profiles. */
  channelId: string | null;
  /** Null if the message was blocked. */
  messageId: string | null;
  /** What the user wrote. Empty unless the `messageContent` intent is enabled. */
  content: string;
  /** The keyword or pattern from the rule that was found. */
  keyword: string | null;
}

/** A rule that lets Discord moderate messages by itself, also while the bot is offline. */
export class AutoModRule {
  readonly #client: Client;

  constructor(
    client: Client,
    /** The data exactly as Discord sent it. */
    readonly raw: RawAutoModRule,
  ) {
    this.#client = client;
  }

  /** The ID of the rule. */
  get id(): string {
    return this.raw.id;
  }

  /** The ID of the server. */
  get guildId(): string {
    return this.raw.guild_id;
  }

  /** The name of the rule. */
  get name(): string {
    return this.raw.name;
  }

  /** Null if Aypa does not know this trigger yet. The number is in `raw.trigger_type`. */
  get trigger(): AutoModTrigger | null {
    return nameOf(TRIGGERS, this.raw.trigger_type);
  }

  /** Whether it is turned on. */
  get enabled(): boolean {
    return this.raw.enabled;
  }

  /** The user who made the rule. */
  get creatorId(): string {
    return this.raw.creator_id;
  }

  /** Changes only what you pass. Lists such as `keywords` are replaced. */
  async edit(options: EditAutoModRuleOptions): Promise<AutoModRule> {
    const raw = await this.#client.rest.patch<RawAutoModRule>(this.#path, {
      body: autoModRuleBody(options, this.raw),
      reason: options.reason,
    });
    return new AutoModRule(this.#client, raw);
  }

  /** Deletes the rule. */
  async delete(reason?: string): Promise<void> {
    await this.#client.rest.delete(this.#path, { reason });
  }

  get #path(): string {
    return `/guilds/${this.guildId}/auto-moderation/rules/${this.id}`;
  }
}

/** Discord replaces the trigger settings and the actions as a whole, so an edit starts from the `current` ones. */
export function autoModRuleBody(options: AutoModRuleOptions): object;
export function autoModRuleBody(options: EditAutoModRuleOptions, current: RawAutoModRule): object;
export function autoModRuleBody(options: EditAutoModRuleOptions & { trigger?: AutoModTrigger }, current?: RawAutoModRule): object {
  const type = current?.trigger_type ?? TRIGGERS[options.trigger!];
  if (!type) throw new AypaError(`Unknown AutoMod trigger "${options.trigger}"`);
  const changed: RawAutoModTrigger = {
    keyword_filter: options.keywords && [...options.keywords],
    regex_patterns: options.patterns && [...options.patterns],
    allow_list: options.allow && [...options.allow],
    presets: options.presets?.map((name) => {
      if (!Object.hasOwn(PRESETS, name)) throw new AypaError(`Unknown AutoMod preset "${name}"`);
      return PRESETS[name];
    }),
    mention_total_limit: options.mentionLimit,
    mention_raid_protection_enabled: options.raidProtection,
  };
  const settings = Object.fromEntries(Object.entries(changed).filter(([, value]) => value !== undefined));
  return {
    name: options.name,
    // Whether to look at messages or at profiles. The trigger decides that, and cannot be changed.
    ...(!current && { trigger_type: type, event_type: type === TRIGGERS.profile ? 2 : 1 }),
    trigger_metadata: Object.keys(settings).length ? { ...current?.trigger_metadata, ...settings } : undefined,
    actions: actionsBody(options, type, current?.actions),
    // Discord's own default is off.
    enabled: options.enabled ?? (current ? undefined : true),
    exempt_roles: options.exemptRoleIds,
    exempt_channels: options.exemptChannelIds,
  };
}

function actionsBody(
  { block, alertChannelId, timeoutMinutes }: EditAutoModRuleOptions,
  trigger: number,
  current?: RawAutoModAction[],
): RawAutoModAction[] | undefined {
  if (current && block === undefined && alertChannelId === undefined && timeoutMinutes === undefined) return undefined;
  const blockType = trigger === TRIGGERS.profile ? ACTIONS.blockMember : ACTIONS.block;
  if (typeof block === "string" && blockType !== ACTIONS.block) {
    throw new AypaError('AutoMod cannot show a text for profiles. Set "block" to true or false');
  }
  const actions = new Map((current ?? [{ type: blockType }]).map((action) => [action.type, action]));
  const set = (type: number, value: unknown, metadata?: RawAutoModAction["metadata"]) => {
    if (value === undefined) return;
    if (value === null || value === false) actions.delete(type);
    else actions.set(type, { type, metadata });
  };
  set(blockType, block, typeof block === "string" ? { custom_message: block } : undefined);
  set(ACTIONS.alert, alertChannelId, { channel_id: alertChannelId ?? undefined });
  set(ACTIONS.timeout, timeoutMinutes, { duration_seconds: Math.round((timeoutMinutes ?? 0) * 60) });
  return [...actions.values()];
}

export function readAutoModAction(raw: RawAutoModExecution): AutoModAction {
  return {
    guildId: raw.guild_id,
    ruleId: raw.rule_id,
    userId: raw.user_id,
    type: nameOf(ACTIONS, raw.action.type),
    trigger: nameOf(TRIGGERS, raw.rule_trigger_type),
    channelId: raw.channel_id ?? null,
    messageId: raw.message_id ?? null,
    content: raw.content ?? "",
    keyword: raw.matched_keyword ?? null,
  };
}

function nameOf<T extends Record<string, number>>(numbers: T, value: number): keyof T | null {
  return Object.keys(numbers).find((name) => numbers[name] === value) ?? null;
}
