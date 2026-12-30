import type { CommandRun } from "./handlers.js";
import type { DisconnectInfo } from "../gateway/gateway.js";
import type { IntentName } from "../gateway/intents.js";
import type { AppInstall } from "../interactions/app-events.js";
import type { Interaction } from "../interactions/index.js";
import type { AuditLogEntry } from "../structures/audit-log.js";
import type { AutoModAction, AutoModRule } from "../structures/auto-mod.js";
import type { Channel, DeletedThread, VoiceStatusChange } from "../structures/channel.js";
import type { EmojiChange } from "../structures/emoji.js";
import type { Guild } from "../structures/guild.js";
import type { CommandPermissionsChange, DeletedIntegration, Integration } from "../structures/integration.js";
import type { DeletedInvite, Invite } from "../structures/invite.js";
import type { Member } from "../structures/member.js";
import type { Message } from "../structures/message.js";
import type { Presence } from "../structures/presence.js";
import type { Role } from "../structures/role.js";
import type { ScheduledEvent } from "../structures/scheduled-event.js";
import type { Purchase, Subscription } from "../structures/shop.js";
import type { DeletedSound, Sound } from "../structures/sound.js";
import type { Stage } from "../structures/stage.js";
import type { StickerChange } from "../structures/sticker.js";
import type { User } from "../structures/user.js";
import type { VoiceChange } from "../structures/voice.js";
import type { GatewayPacket } from "../types/index.js";

/** Events that never arrive without one of these intents. @internal */
export const NEEDED_INTENTS: { [K in keyof ClientEvents]?: readonly IntentName[] } = {
  messageCreate: ["guildMessages", "directMessages"],
  messageUpdate: ["guildMessages", "directMessages"],
  messageDelete: ["guildMessages", "directMessages"],
  guildAdd: ["guilds"],
  guildUpdate: ["guilds"],
  guildUnavailable: ["guilds"],
  guildAvailable: ["guilds"],
  guildRemove: ["guilds"],
  channelCreate: ["guilds"],
  channelUpdate: ["guilds"],
  channelDelete: ["guilds"],
  threadCreate: ["guilds"],
  threadUpdate: ["guilds"],
  threadDelete: ["guilds"],
  roleCreate: ["guilds"],
  roleUpdate: ["guilds"],
  roleDelete: ["guilds"],
  memberAdd: ["guildMembers"],
  memberUpdate: ["guildMembers"],
  memberRemove: ["guildMembers"],
  banAdd: ["guildModeration"],
  banRemove: ["guildModeration"],
  reactionAdd: ["guildMessageReactions", "directMessageReactions"],
  reactionRemove: ["guildMessageReactions", "directMessageReactions"],
  reactionsClear: ["guildMessageReactions", "directMessageReactions"],
  typingStart: ["guildMessageTyping", "directMessageTyping"],
  pinsUpdate: ["guilds", "directMessages"],
  voiceStatusUpdate: ["guilds"],
  stageStart: ["guilds"],
  stageUpdate: ["guilds"],
  stageEnd: ["guilds"],
  stickersUpdate: ["guildExpressions"],
  soundCreate: ["guildExpressions"],
  soundUpdate: ["guildExpressions"],
  soundDelete: ["guildExpressions"],
  voiceChange: ["guildVoiceStates"],
  pollVoteAdd: ["guildMessagePolls", "directMessagePolls"],
  pollVoteRemove: ["guildMessagePolls", "directMessagePolls"],
  inviteCreate: ["guildInvites"],
  inviteDelete: ["guildInvites"],
  emojisUpdate: ["guildExpressions"],
  scheduledEventCreate: ["guildScheduledEvents"],
  scheduledEventUpdate: ["guildScheduledEvents"],
  scheduledEventDelete: ["guildScheduledEvents"],
  auditLogEntry: ["guildModeration"],
  autoModAction: ["autoModerationExecution"],
  autoModRuleCreate: ["autoModerationConfiguration"],
  autoModRuleUpdate: ["autoModerationConfiguration"],
  autoModRuleDelete: ["autoModerationConfiguration"],
  presenceUpdate: ["guildPresences"],
  threadMembersUpdate: ["guilds"],
  voiceStartUpdate: ["guilds"],
  voiceEffect: ["guildVoiceStates"],
  scheduledEventUserAdd: ["guildScheduledEvents"],
  scheduledEventUserRemove: ["guildScheduledEvents"],
  integrationCreate: ["guildIntegrations"],
  integrationUpdate: ["guildIntegrations"],
  integrationDelete: ["guildIntegrations"],
  webhooksUpdate: ["guildWebhooks"],
};

/** A message that was deleted. */
export interface DeletedMessage {
  /** The ID of the message. */
  id: string;
  /** The ID of the channel. */
  channelId: string;
  /** Null in direct messages. */
  guildId: string | null;
  /** What it said. Undefined unless the message was cached, see the `cache` option. */
  message: Message | undefined;
}

/** A user who left, was kicked or banned, or whose ban was lifted. */
export interface GuildUser {
  /** The ID of the server. */
  guildId: string;
  /** The user. */
  user: User;
}

/** A user who left a server, or was kicked or banned. */
export interface RemovedMember extends GuildUser {
  /** With the roles they had. Undefined unless members are cached, see the `cache` option. */
  member: Member | undefined;
}

/** People joined or left a thread. */
export interface ThreadMembersChange {
  /** The ID of the thread. */
  threadId: string;
  /** The ID of the server. */
  guildId: string;
  /** Discord stops counting at 50. */
  memberCount: number;
  /** The IDs of those who joined. */
  addedIds: string[];
  /** The IDs of those who left. */
  removedIds: string[];
}

/** Someone clicked on "Interested" for a scheduled event, or took it back. */
export interface ScheduledEventUser {
  /** The ID of the event. */
  eventId: string;
  /** The ID of the user. */
  userId: string;
  /** The ID of the server. */
  guildId: string;
}

/** Someone sent an emoji reaction or a soundboard sound into a voice channel. */
export interface VoiceEffect {
  /** The ID of the user. */
  userId: string;
  /** The ID of the channel. */
  channelId: string;
  /** The ID of the server. */
  guildId: string;
  /** The same format `react()` takes. */
  emoji: string | null;
  /** The ID of the sound, if it was one. */
  soundId: string | null;
}

/** When people started to use a voice channel. */
export interface VoiceStartChange {
  /** The ID of the channel. */
  channelId: string;
  /** The ID of the server. */
  guildId: string;
  /** Since when people are in the voice channel. Null if everyone has left. */
  startedAt: Date | null;
}

/** A server that the bot is no longer in. */
export interface RemovedGuild {
  /** The ID of the server. */
  id: string;
  /** Undefined if it was not cached. */
  guild: Guild | undefined;
}

/** A server that Discord has a problem with. */
export interface UnavailableGuild {
  /** The ID of the server. */
  id: string;
  /** How it was before. Undefined if it was not cached. */
  guild: Guild | undefined;
}

/** A role that was deleted. */
export interface DeletedRole {
  /** The ID of the role. */
  id: string;
  /** The ID of the server. */
  guildId: string;
  /** Undefined if it was not cached. */
  role: Role | undefined;
}

/** A reaction to a message. */
export interface Reaction {
  /** The ID of the user. */
  userId: string;
  /** The ID of the channel. */
  channelId: string;
  /** The ID of the message. */
  messageId: string;
  /** Null in direct messages. */
  guildId: string | null;
  /** The same format `react()` takes: a unicode emoji ("👍") or a custom one ("name:id"). */
  emoji: string;
  /** Whether it is a super reaction, which has an animation. */
  isSuper: boolean;
}

/** Someone reacted to a message. */
export interface AddedReaction extends Reaction {
  /** Who reacted. Null in direct messages. */
  member: Member | null;
}

/** All reactions of a message were removed, or all with one emoji. */
export interface ClearedReactions {
  /** The ID of the channel. */
  channelId: string;
  /** The ID of the message. */
  messageId: string;
  /** Null in direct messages. */
  guildId: string | null;
  /** Null if all of them were removed. */
  emoji: string | null;
}

/** Someone started to type. */
export interface Typing {
  /** The ID of the user. */
  userId: string;
  /** The ID of the channel. */
  channelId: string;
  /** Null in direct messages. */
  guildId: string | null;
  /** Null in direct messages. */
  member: Member | null;
}

/** A message was pinned or unpinned. */
export interface PinsChange {
  /** The ID of the channel. */
  channelId: string;
  /** Null in direct messages. */
  guildId: string | null;
  /** When the newest pinned message was pinned. Null if there is none. */
  lastPinnedAt: Date | null;
}

/** Someone voted in a poll, or took the vote back. */
export interface PollVote {
  /** The ID of the user. */
  userId: string;
  /** The ID of the channel. */
  channelId: string;
  /** The ID of the message. */
  messageId: string;
  /** Null in direct messages. */
  guildId: string | null;
  /** The `id` of an answer in `message.poll`. */
  answerId: number;
}

/** What each event passes to its listeners. */
export interface ClientEvents {
  /** The bot is online and its servers are loaded. Emitted again if Discord starts a new session after a disconnect. */
  ready: [];
  /** The bot was added to a server. */
  guildAdd: [guild: Guild];
  /** `old` is undefined if the server was not cached. */
  guildUpdate: [guild: Guild, old: Guild | undefined];
  /** Discord has a problem with a server, so nothing works there for a while. The bot is still in it. */
  guildUnavailable: [guild: UnavailableGuild];
  /** The problem from `guildUnavailable` is over, or one from before the bot started. */
  guildAvailable: [guild: Guild];
  /** The bot was removed from a server, or the server was deleted. */
  guildRemove: [guild: RemovedGuild];
  /** Someone joined a server. Needs the `guildMembers` intent. */
  memberAdd: [member: Member];
  /** A member's nickname, roles, timeout or profile changed. `old` is undefined if the member was not cached. Needs the `guildMembers` intent. */
  memberUpdate: [member: Member, old: Member | undefined];
  /** Someone left a server or was removed. Needs the `guildMembers` intent. */
  memberRemove: [member: RemovedMember];
  /** Needs the `guildModeration` intent. */
  banAdd: [ban: GuildUser];
  /** Needs the `guildModeration` intent. */
  banRemove: [ban: GuildUser];
  /** A channel was made. */
  channelCreate: [channel: Channel];
  /** `old` is undefined if the channel was not cached. */
  channelUpdate: [channel: Channel, old: Channel | undefined];
  /** A channel was deleted. */
  channelDelete: [channel: Channel];
  /** Someone started a thread, or made a post in a forum. */
  threadCreate: [thread: Channel];
  /** Also when a thread is archived or opened again. `old` is undefined if the thread was not cached, like archived ones. */
  threadUpdate: [thread: Channel, old: Channel | undefined];
  /** A thread was deleted. */
  threadDelete: [thread: DeletedThread];
  /** A role was made. */
  roleCreate: [role: Role];
  /** `old` is undefined if the role was not cached. */
  roleUpdate: [role: Role, old: Role | undefined];
  /** A role was deleted. */
  roleDelete: [role: DeletedRole];
  /** Needs the `guildMessageReactions` or `directMessageReactions` intent. */
  reactionAdd: [reaction: AddedReaction];
  /** Needs the `guildMessageReactions` or `directMessageReactions` intent. */
  reactionRemove: [reaction: Reaction];
  /** Needs the `guildMessageReactions` or `directMessageReactions` intent. */
  reactionsClear: [reactions: ClearedReactions];
  /**
   * Someone added the app to a server or to their account. Only arrives over the web: see `listen()`, and
   * turn on the event under "Webhooks" in the Discord developer portal.
   */
  appAdd: [install: AppInstall];
  /** Someone took back all the rights of the app. Not when a bot is kicked, see `guildRemove`. Arrives like `appAdd`. */
  appRemove: [user: User];
  /** Someone bought something from the bot, or got it for free. */
  purchaseCreate: [purchase: Purchase];
  /** Usually because a subscription has ended. */
  purchaseUpdate: [purchase: Purchase];
  /** Discord gave the money back, or a test purchase was deleted. */
  purchaseDelete: [purchase: Purchase];
  /** Someone subscribed to one of your products. */
  subscriptionCreate: [subscription: Subscription];
  /** For example, it was renewed or canceled. */
  subscriptionUpdate: [subscription: Subscription];
  /** A subscription was removed. */
  subscriptionDelete: [subscription: Subscription];
  /** Someone started typing. Needs the `guildMessageTyping` or `directMessageTyping` intent. */
  typingStart: [typing: Typing];
  /** A message was pinned or unpinned. */
  pinsUpdate: [change: PinsChange];
  /**
   * Someone joined, left or moved between voice channels, or was muted, started streaming and so on.
   * Compare the `channelId` of `before` and `after` to tell them apart. Needs the `guildVoiceStates` intent.
   */
  voiceChange: [change: VoiceChange];
  /** The text below the name of a voice channel changed. */
  voiceStatusUpdate: [change: VoiceStatusChange];
  /** A stage channel went live. */
  stageStart: [stage: Stage];
  /** The topic of a live stage changed. */
  stageUpdate: [stage: Stage];
  /** A stage is over. */
  stageEnd: [stage: Stage];
  /** Needs the `guildMessagePolls` or `directMessagePolls` intent. */
  pollVoteAdd: [vote: PollVote];
  /** Needs the `guildMessagePolls` or `directMessagePolls` intent. */
  pollVoteRemove: [vote: PollVote];
  /** Needs the `guildInvites` intent and the `ManageChannels` permission. */
  inviteCreate: [invite: Invite];
  /** Needs the `guildInvites` intent and the `ManageChannels` permission. */
  inviteDelete: [invite: DeletedInvite];
  /** Emojis were added, changed or removed. Needs the `guildExpressions` intent. */
  emojisUpdate: [change: EmojiChange];
  /** Stickers were added, changed or removed. Needs the `guildExpressions` intent. */
  stickersUpdate: [change: StickerChange];
  /** Needs the `guildExpressions` intent. */
  soundCreate: [sound: Sound];
  /** Needs the `guildExpressions` intent. */
  soundUpdate: [sound: Sound];
  /** Needs the `guildExpressions` intent. */
  soundDelete: [sound: DeletedSound];
  /** Needs the `guildScheduledEvents` intent. */
  scheduledEventCreate: [event: ScheduledEvent];
  /** Also when an event starts or ends. Needs the `guildScheduledEvents` intent. */
  scheduledEventUpdate: [event: ScheduledEvent];
  /** Needs the `guildScheduledEvents` intent. */
  scheduledEventDelete: [event: ScheduledEvent];
  /** Something was added to a server's audit log. Needs the `guildModeration` intent and the `ViewAuditLog` permission. */
  auditLogEntry: [entry: AuditLogEntry];
  /**
   * An AutoMod rule did something, such as blocking a message. Emitted once for each action, so a rule
   * that blocks and alerts emits it twice. Needs the `autoModerationExecution` intent and the
   * `ManageGuild` permission.
   */
  autoModAction: [action: AutoModAction];
  /** Needs the `autoModerationConfiguration` intent and the `ManageGuild` permission. */
  autoModRuleCreate: [rule: AutoModRule];
  /** Needs the `autoModerationConfiguration` intent and the `ManageGuild` permission. */
  autoModRuleUpdate: [rule: AutoModRule];
  /** Needs the `autoModerationConfiguration` intent and the `ManageGuild` permission. */
  autoModRuleDelete: [rule: AutoModRule];
  /**
   * Someone came online, went offline, or started or stopped doing something. Emitted once for each
   * server they share with the bot. `old` is undefined if they were offline or presences are not cached.
   * Needs the `guildPresences` intent.
   */
  presenceUpdate: [presence: Presence, old: Presence | undefined];
  /** People joined or left a thread. Without the `guildMembers` intent only for the bot itself. */
  threadMembersUpdate: [change: ThreadMembersChange];
  /** Needs the `guildScheduledEvents` intent. */
  scheduledEventUserAdd: [user: ScheduledEventUser];
  /** Needs the `guildScheduledEvents` intent. */
  scheduledEventUserRemove: [user: ScheduledEventUser];
  /** Someone sent an emoji or a sound into the voice channel the bot is in. Needs the `guildVoiceStates` intent. */
  voiceEffect: [effect: VoiceEffect];
  /** The first person joined a voice channel, or the last one left. */
  voiceStartUpdate: [change: VoiceStartChange];
  /** A bot or another service was added to a server. Needs the `guildIntegrations` intent. */
  integrationCreate: [integration: Integration];
  /** Needs the `guildIntegrations` intent. */
  integrationUpdate: [integration: Integration];
  /** Needs the `guildIntegrations` intent. */
  integrationDelete: [integration: DeletedIntegration];
  /** A webhook of a channel was added, changed or removed. Discord does not say which one. Needs the `guildWebhooks` intent. */
  webhooksUpdate: [change: { guildId: string; channelId: string }];
  /** Server admins changed who can use the bot's commands. */
  commandPermissionsUpdate: [change: CommandPermissionsChange];
  /** The bot's own name or pictures changed. */
  botUpdate: [user: User, old: User | undefined];
  /** Someone sent a message, or the bot did. */
  messageCreate: [message: Message];
  /** Also when Discord adds the preview of a link. `old` is undefined if the message was not cached. */
  messageUpdate: [message: Message, old: Message | undefined];
  /** Emitted once per message, also for bulk deletes. */
  messageDelete: [message: DeletedMessage];
  /** Any interaction, before its registered handler runs. Useful for logging or handling everything yourself. */
  interactionCreate: [interaction: Interaction];
  /** Someone used a command, and it is done. Tells how long it took and whether it worked. */
  commandRun: [run: CommandRun];
  /** Every gateway event exactly as Discord sent it, including ones Aypa has no event for. */
  raw: [packet: GatewayPacket];
  /** The connection was lost. Aypa reconnects by itself when `reconnecting` is true. */
  disconnect: [info: DisconnectInfo];
  /** The connection is back, and nothing was missed. If something was, `ready` is emitted instead. */
  resume: [info: { shard: number }];
  /** A fatal connection error, or anything thrown by one of your event handlers. */
  error: [error: Error];
}

/** Events that `client.waitFor()` can wait for. */
export type WaitableEvent = Exclude<keyof ClientEvents, "ready" | "error">;

/** Emits an event, sending anything a handler throws to "error" so it cannot break the connection. */
export type Emit = <K extends Exclude<keyof ClientEvents, "error">>(event: K, ...args: ClientEvents[K]) => void;
