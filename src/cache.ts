import type { Client } from "./client.js";
import { AypaError } from "./errors.js";
import type { IntentName } from "./gateway/intents.js";
import { Channel } from "./structures/channel.js";
import type { Emoji } from "./structures/emoji.js";
import { Guild } from "./structures/guild.js";
import { Member } from "./structures/member.js";
import { Message } from "./structures/message.js";
import { Presence } from "./structures/presence.js";
import { Role } from "./structures/role.js";
import type { Sticker } from "./structures/sticker.js";
import { VoiceState } from "./structures/voice.js";
import type { GatewayEvents, RawChannel, RawEmoji, RawGuild, RawMember, RawPresence, RawRole, RawSticker, RawVoiceState } from "./types/index.js";

/** Which members to remember. */
export interface MemberCacheOptions {
  /** How many to remember in each server. Those that did nothing for the longest time are forgotten first. */
  limit?: number;
  /** Return false for members that should not be remembered. */
  filter?: (member: Member) => boolean;
}

/** Something that Aypa remembers unless a bot leaves it out. */
export type CachePart = "emojis" | "stickers" | "threads";

/** What to remember besides servers, channels and roles. These need much more memory, so they are off by default. */
export interface CacheOptions {
  /**
   * Remember members, for `guild.members` and the `old` ones in events. Large bots can choose which:
   * `{ limit: 1000 }`. The bot itself is always remembered. Needs the `guilds` and `guildMembers` intents.
   */
  members?: boolean | MemberCacheOptions;
  /**
   * How many of the last messages to remember in each channel, for `channel.messages` and for what a
   * message said before it was edited or deleted. Needs the `guildMessages` or `directMessages` intent,
   * and `messageContent` to see the text.
   */
  messages?: number;
  /** Remember who is online and what they do, for `member.presence`. Needs the `guilds` and `guildPresences` intents. */
  presences?: boolean;
  /** What not to remember, to save memory: `["emojis", "stickers", "threads"]`. `guild.emojis` is then empty, for example. */
  leaveOut?: readonly CachePart[];
}

/** How many channels to remember messages of when Discord does not tell us that a channel is gone. */
const UNKNOWN_CHANNELS = 1000;

const PARTS: readonly CachePart[] = ["emojis", "stickers", "threads"];

/** For servers and channels that nothing is remembered of. */
const NOTHING: ReadonlyMap<string, never> = new Map<string, never>();

/** Remembers servers, channels, roles and who is in a voice channel, and more if a bot asks for it. */
export class Cache {
  readonly guilds = new Map<string, Guild>();
  readonly channels = new Map<string, Channel>();
  readonly #client: Client;
  readonly #enabled: boolean;
  /** Whether Discord tells us when voice states change. */
  readonly #voice: boolean;
  /** By server and user ID. Undefined if members are not remembered. */
  readonly #members: Map<string, Map<string, Member>> | undefined;
  /** By server and user ID, without people who are offline. */
  readonly #presences: Map<string, Map<string, Presence>> | undefined;
  /** By channel and message ID, the oldest first. */
  readonly #messages = new Map<string, Map<string, Message>>();
  /** Channels with messages that are not in `channels`, such as direct messages. The one used last is at the end. */
  readonly #unknownChannels = new Set<string>();
  readonly #messageLimit: number;
  readonly #memberLimit: number;
  readonly #memberFilter: ((member: Member) => boolean) | undefined;
  readonly #leftOut: ReadonlySet<CachePart>;

  constructor(client: Client, options: boolean | CacheOptions) {
    const { members = false, messages = 0, presences = false, leaveOut = [] } = typeof options === "object" ? options : {};
    if (!Number.isInteger(messages) || messages < 0) throw new AypaError(`"cache.messages" has to be a whole number, got ${messages}`);
    const { limit = Infinity, filter } = typeof members === "object" ? members : {};
    if (limit !== Infinity && !(Number.isInteger(limit) && limit > 0)) throw new AypaError(`"cache.members.limit" has to be a whole number above 0, got ${limit}`);
    const unknown = leaveOut.find((part) => !PARTS.includes(part));
    if (unknown !== undefined) throw new AypaError(`"cache.leaveOut" can only have ${PARTS.join(", ")}, got "${unknown}"`);
    const need = (what: string, ...intents: IntentName[]) => {
      const missing = intents.filter((name) => !client.hasIntent(name));
      if (missing.length) throw new AypaError(`Remembering ${what} needs the ${missing.join(" and ")} intent${missing.length > 1 ? "s" : ""}`);
    };
    // Without these, what is remembered would soon be wrong.
    if (members) need("members", "guilds", "guildMembers");
    if (presences) need("presences", "guilds", "guildPresences");
    if (messages && !client.hasIntent("directMessages")) need("messages", "guildMessages");
    this.#client = client;
    this.#enabled = options !== false;
    this.#voice = client.hasIntent("guildVoiceStates");
    this.#members = members ? new Map() : undefined;
    this.#presences = presences ? new Map() : undefined;
    this.#messageLimit = messages;
    this.#memberLimit = limit;
    this.#memberFilter = filter;
    this.#leftOut = new Set(leaveOut);
  }

  /** Whether it is worth asking Discord for presences. */
  get wantsPresences(): boolean {
    return this.#presences !== undefined;
  }

  membersOf(guildId: string): ReadonlyMap<string, Member> {
    return this.#members?.get(guildId) ?? NOTHING;
  }

  presencesOf(guildId: string): ReadonlyMap<string, Presence> {
    return this.#presences?.get(guildId) ?? NOTHING;
  }

  messagesOf(channelId: string): ReadonlyMap<string, Message> {
    return this.#messages.get(channelId) ?? NOTHING;
  }

  /** Discord leaves some fields out of updates, so those are kept from before. */
  setMember(guildId: string, raw: Partial<RawMember> & Pick<RawMember, "user">): { member: Member; old: Member | undefined } {
    const old = this.membersOf(guildId).get(raw.user.id);
    const member = new Member(this.#client, guildId, { ...old?.raw, ...raw } as RawMember);
    if (this.#members && this.guilds.has(guildId)) this.#keepMember(inner(this.#members, guildId), member);
    return { member, old };
  }

  #keepMember(members: Map<string, Member>, member: Member): void {
    const isMe = this.#client.isMe(member.id);
    const keep = isMe || !this.#memberFilter || this.#memberFilter(member);
    // Those that did something last have to be at the end. Without a limit, everyone stays in place for loops that wait.
    if (!keep || this.#memberLimit !== Infinity) members.delete(member.id);
    if (keep) members.set(member.id, member);
    if (members.size <= this.#memberLimit) return;
    for (const id of members.keys()) {
      if (this.#client.isMe(id)) continue;
      members.delete(id);
      break;
    }
  }

  /** For members that come along with something else. */
  meetMember(guildId: string | undefined, raw: RawMember): void {
    const members = guildId && this.#members?.get(guildId);
    const known = members && members.get(raw.user.id);
    if (known) this.#keepMember(members, known);
    else if (this.#members && guildId) this.setMember(guildId, raw);
  }

  /** Forgets a member who left. */
  removeMember(guildId: string, userId: string): Member | undefined {
    this.#presences?.get(guildId)?.delete(userId);
    const member = this.membersOf(guildId).get(userId);
    this.#members?.get(guildId)?.delete(userId);
    return member;
  }

  setPresence(guildId: string, raw: Omit<RawPresence, "guild_id">): { presence: Presence; old: Presence | undefined } {
    const old = this.presencesOf(guildId).get(raw.user.id);
    const presence = new Presence(guildId, raw);
    if (this.#presences && this.guilds.has(guildId)) {
      if (presence.status === "offline") this.#presences.get(guildId)?.delete(raw.user.id);
      else inner(this.#presences, guildId).set(raw.user.id, presence);
    }
    return { presence, old };
  }

  addMessage(message: Message): void {
    if (!this.#messageLimit) return;
    const messages = inner(this.#messages, message.channelId);
    messages.set(message.id, message);
    if (messages.size > this.#messageLimit) messages.delete(messages.keys().next().value!);
    if (this.channels.has(message.channelId)) return;
    this.#unknownChannels.delete(message.channelId);
    this.#unknownChannels.add(message.channelId);
    if (this.#unknownChannels.size > UNKNOWN_CHANNELS) {
      const [oldest] = this.#unknownChannels;
      this.#unknownChannels.delete(oldest!);
      this.#messages.delete(oldest!);
    }
  }

  /** Returns the message from before. Messages that are not remembered stay out, because they would be in the wrong order. */
  updateMessage(message: Message): Message | undefined {
    const messages = this.#messages.get(message.channelId);
    const old = messages?.get(message.id);
    if (old) messages!.set(message.id, message);
    return old;
  }

  removeMessage(channelId: string, id: string): Message | undefined {
    const messages = this.#messages.get(channelId);
    const message = messages?.get(id);
    messages?.delete(id);
    return message;
  }

  addGuild(data: GatewayEvents["GUILD_CREATE"]): Guild {
    // Taken out, so that large servers do not stay in memory with all their members.
    const { channels, threads, members, presences, voice_states, stage_instances, guild_scheduled_events, ...raw } = data;
    this.#strip(raw);
    // Discord sends this again after an outage or a lost session. The messages are still good then.
    const before = this.#dropGuild(raw.id);
    const own = new Map<string, Channel>();
    const voice = new Map<string, VoiceState>();
    for (const { member: _, ...state } of this.#voice ? voice_states : []) {
      voice.set(state.user_id, new VoiceState(this.#client, raw.id, state));
    }
    const guild = new Guild(this.#client, raw, own, raw.member_count, voice);
    for (const channel of [...channels, ...(this.#leftOut.has("threads") ? [] : threads)]) {
      own.set(channel.id, new Channel(this.#client, { ...channel, guild_id: raw.id }));
    }
    if (this.#enabled) {
      this.guilds.set(raw.id, guild);
      for (const [id, channel] of own) this.channels.set(id, channel);
      if (this.#members) for (const member of members) this.setMember(raw.id, member);
      if (this.#presences) for (const presence of presences) this.setPresence(raw.id, presence);
    }
    for (const id of before?.channels.keys() ?? []) if (!own.has(id)) this.#messages.delete(id);
    return guild;
  }

  updateGuild(data: RawGuild): Guild {
    const raw = this.#strip({ ...data });
    const old = this.guilds.get(raw.id);
    const guild = new Guild(this.#client, raw, old?.channels, old?.memberCount, old?.voiceStates);
    if (old) this.guilds.set(raw.id, guild);
    return guild;
  }

  #strip<T extends RawGuild>(raw: T): T {
    if (this.#leftOut.has("emojis")) raw.emojis = [];
    if (this.#leftOut.has("stickers")) raw.stickers = [];
    return raw;
  }

  removeGuild(id: string): Guild | undefined {
    const guild = this.#dropGuild(id);
    for (const channelId of guild?.channels.keys() ?? []) this.#messages.delete(channelId);
    return guild;
  }

  #dropGuild(id: string): Guild | undefined {
    const guild = this.guilds.get(id);
    this.#members?.delete(id);
    this.#presences?.delete(id);
    this.guilds.delete(id);
    for (const channelId of guild?.channels.keys() ?? []) this.channels.delete(channelId);
    return guild;
  }

  countMembers(guildId: string, change: 1 | -1): void {
    const guild = this.guilds.get(guildId) as { memberCount: number } | undefined;
    if (guild) guild.memberCount += change;
  }

  setChannel(raw: RawChannel): Channel {
    const channel = new Channel(this.#client, raw);
    const siblings = channel.isThread && this.#leftOut.has("threads") ? undefined : this.#channelsOf(raw.guild_id);
    if (siblings) {
      siblings.set(raw.id, channel);
      this.channels.set(raw.id, channel);
      // Discord sends no events for the threads of a channel that the bot can no longer see.
      if (channel.hidden) this.syncThreads(raw.guild_id!, [raw.id], []);
    }
    return channel;
  }

  /** Replaces the active threads of these channels, or of the whole server. */
  syncThreads(guildId: string, channelIds: readonly string[] | undefined, threads: readonly RawChannel[]): void {
    const current = new Set(threads.map(({ id }) => id));
    for (const { id, isThread, parentId } of this.guilds.get(guildId)?.channels.values() ?? []) {
      if (isThread && !current.has(id) && (!channelIds || channelIds.includes(parentId!))) this.removeChannel(id, guildId);
    }
    for (const thread of threads) this.setChannel({ ...thread, guild_id: guildId });
  }

  /** Also forgets the threads in the channel. */
  removeChannel(id: string, guildId: string | undefined): void {
    const siblings = this.#channelsOf(guildId);
    if (!siblings) return;
    for (const channel of siblings.values()) {
      if (channel.id !== id && !(channel.isThread && channel.parentId === id)) continue;
      siblings.delete(channel.id);
      this.channels.delete(channel.id);
      this.#messages.delete(channel.id);
    }
  }

  /** Returns the state before and after. Before is undefined if the server is not cached. */
  setVoiceState(guildId: string, { member: _, ...raw }: RawVoiceState): { before: VoiceState | null | undefined; after: VoiceState | null } {
    const states = this.guilds.get(guildId)?.voiceStates as Map<string, VoiceState> | undefined;
    const before = states && (states.get(raw.user_id) ?? null);
    const after = raw.channel_id === null ? null : new VoiceState(this.#client, guildId, raw);
    if (after) states?.set(raw.user_id, after);
    else states?.delete(raw.user_id);
    return { before, after };
  }

  /** Returns the emojis from before, if the server is cached. */
  setEmojis(guildId: string, emojis: RawEmoji[]): Emoji[] | undefined {
    const guild = this.#leftOut.has("emojis") ? undefined : this.guilds.get(guildId);
    const old = guild?.emojis;
    if (guild) guild.raw.emojis = emojis;
    return old;
  }

  /** Returns the stickers from before, if the server is cached. */
  setStickers(guildId: string, stickers: RawSticker[]): Sticker[] | undefined {
    const guild = this.#leftOut.has("stickers") ? undefined : this.guilds.get(guildId);
    const old = guild?.stickers;
    if (guild) guild.raw.stickers = stickers;
    return old;
  }

  setRole(guildId: string, raw: RawRole): Role {
    const role = new Role(this.#client, guildId, raw);
    this.#rolesOf(guildId)?.set(raw.id, role);
    return role;
  }

  removeRole(guildId: string, id: string): Role | undefined {
    const roles = this.#rolesOf(guildId);
    const role = roles?.get(id);
    roles?.delete(id);
    return role;
  }

  // Read-only for users of the library; only the cache changes these maps.
  #channelsOf(guildId = ""): Map<string, Channel> | undefined {
    return this.guilds.get(guildId)?.channels as Map<string, Channel> | undefined;
  }

  #rolesOf(guildId: string): Map<string, Role> | undefined {
    return this.guilds.get(guildId)?.roles as Map<string, Role> | undefined;
  }
}

/** The map in a map, made if there is none yet. */
function inner<T>(maps: Map<string, Map<string, T>>, key: string): Map<string, T> {
  let map = maps.get(key);
  if (!map) maps.set(key, (map = new Map()));
  return map;
}
