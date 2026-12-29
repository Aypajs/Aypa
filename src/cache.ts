import type { Client } from "./client.js";
import { type CacheStore, StoreQueue } from "./cache-store.js";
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
import type { GatewayEvents, RawChannel, RawEmoji, RawGuild, RawMember, RawMessage, RawPresence, RawRole, RawSticker, RawVoiceState } from "./types/index.js";

/** Tells the listeners. Returns a promise if that has to wait for the store. */
export type Emission = () => unknown;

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
  /**
   * Keeps members and messages in a place of your own too, such as Redis or `cacheFile()` from
   * `aypa/storage`. Then the `old` ones in events are still known after a restart, and with small numbers
   * in `members` and `messages`. Needs one of the two.
   */
  store?: CacheStore;
  /** Days until the store forgets a message after it was sent, and a member after the last change. Default: 7. */
  storeDays?: number;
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
  /** The bot itself by server ID, which Discord always sends. */
  readonly #me = new Map<string, Member>();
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
  readonly #store: StoreQueue | undefined;

  constructor(client: Client, options: boolean | CacheOptions) {
    const { members = false, messages = 0, presences = false, leaveOut = [], store, storeDays = 7 } = typeof options === "object" ? options : {};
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
    if (store && !members && !messages) throw new AypaError('"cache.store" needs "cache.members" or "cache.messages", which say what to keep there');
    this.#store = store && new StoreQueue(client, store, storeDays);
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

  me(guildId: string): Member | undefined {
    return this.#me.get(guildId);
  }

  presencesOf(guildId: string): ReadonlyMap<string, Presence> {
    return this.#presences?.get(guildId) ?? NOTHING;
  }

  messagesOf(channelId: string): ReadonlyMap<string, Message> {
    return this.#messages.get(channelId) ?? NOTHING;
  }

  /** A member the bot remembers, or that is in the store. */
  async findMember(guildId: string, id: string): Promise<Member | undefined> {
    const key = memberKey(guildId, id);
    return this.membersOf(guildId).get(id) ?? (this.#members && this.#store?.run(key, () => this.#readMember(guildId, id)));
  }

  /** A message the bot remembers, or that is in the store. */
  async findMessage(channelId: string, id: string): Promise<Message | undefined> {
    const key = messageKey(channelId, id);
    return this.#messages.get(channelId)?.get(id) ?? (this.#messageLimit ? this.#store?.run(key, () => this.#readMessage(channelId, id)) : undefined);
  }

  /** Someone who joined. Emits after what is still going on for the same person. */
  memberAdded(guildId: string, raw: RawMember, emit: (member: Member) => void): Emission {
    const key = memberKey(guildId, raw.user.id);
    // Someone who left and is back at once.
    const before = this.#store?.busy(key) ? this.#store.run(key, async () => {}) : undefined;
    const member = this.loadMember(guildId, raw);
    return () => (before ? before.then(() => emit(member)) : emit(member));
  }

  /** Emits what changed. Waits for the store if only that knows how the member was. */
  memberChanged(guildId: string, raw: Partial<RawMember> & Pick<RawMember, "user">, emit: (member: Member, old: Member | undefined) => void): Emission {
    const { member, old } = this.setMember(guildId, raw);
    const store = this.#members && this.#store;
    if (!store) return () => emit(member, old);
    const key = memberKey(guildId, member.id);
    if (old && !store.busy(key)) {
      void store.run(key, () => this.#writeMember(member));
      return () => emit(member, old);
    }
    let full = member;
    const before = store.take(
      key,
      async () => {
        const known = await this.#readMember(guildId, member.id, old);
        full = this.#fillIn(member, known);
        return known;
      },
      (known) => this.#writeChanged(full, known),
    );
    return () => before.then((known) => emit(full, known));
  }

  /** Emits who left. Waits for the store if only that knows them. */
  memberRemoved(guildId: string, userId: string, emit: (member: Member | undefined) => void): Emission {
    const member = this.removeMember(guildId, userId);
    const store = this.#members && this.#store;
    if (!store) return () => emit(member);
    const known = this.#take(store, memberKey(guildId, userId), member, () => this.#readMember(guildId, userId, member));
    return () => (known instanceof Promise ? known.then(emit) : emit(known));
  }

  /** Emits how a message was before it was edited. Waits for the store if only that knows it. */
  messageChanged(message: Message, emit: (old: Message | undefined) => void): Emission {
    const old = this.updateMessage(message);
    const store = this.#messageLimit ? this.#store : undefined;
    if (!store) return () => emit(old);
    const key = messageKey(message.channelId, message.id);
    if (old && !store.busy(key)) {
      void store.run(key, () => this.#writeMessage(message));
      return () => emit(old);
    }
    const before = store.take(key, async () => old ?? this.#readMessage(message.channelId, message.id), () => this.#writeMessage(message));
    return () => before.then(emit);
  }

  /** Emits the messages that were deleted, in this order. Waits for the store if only that knows one of them. */
  messagesRemoved(channelId: string, ids: readonly string[], emit: (id: string, message: Message | undefined) => void): Emission {
    const store = this.#messageLimit ? this.#store : undefined;
    const known = ids.map((id) => {
      const message = this.removeMessage(channelId, id);
      return store ? this.#take(store, messageKey(channelId, id), message, async () => message ?? this.#readMessage(channelId, id)) : message;
    });
    const emitAll = (messages: readonly (Message | undefined)[]) => messages.forEach((message, i) => emit(ids[i]!, message));
    if (known.some((message) => message instanceof Promise)) return () => Promise.all(known).then(emitAll);
    return () => emitAll(known as (Message | undefined)[]);
  }

  /** Forgets something in the store, and returns how it was. */
  #take<T>(store: StoreQueue, key: string, remembered: T | undefined, read: () => Promise<T | undefined>): T | undefined | Promise<T | undefined> {
    if (remembered !== undefined && !store.busy(key)) {
      void store.run(key, () => store.forget(key));
      return remembered;
    }
    return store.take(key, read, () => store.forget(key));
  }

  /** What is in memory is newer, but it can have less. */
  async #readMember(guildId: string, id: string, remembered?: Member): Promise<Member | undefined> {
    const raw = await this.#store!.read<RawMember>(memberKey(guildId, id));
    return raw ? new Member(this.#client, guildId, { ...raw, ...remembered?.raw }) : remembered;
  }

  async #readMessage(channelId: string, id: string): Promise<Message | undefined> {
    const raw = await this.#store!.read<RawMessage>(messageKey(channelId, id));
    return raw && new Message(this.#client, raw);
  }

  async #writeMember(member: Member): Promise<void> {
    const key = memberKey(member.guildId, member.id);
    if (this.#wants(member)) await this.#store!.write(key, member.raw);
    else await this.#store!.forget(key);
  }

  #writeMessage(message: Message): Promise<void> {
    return this.#store!.write(messageKey(message.channelId, message.id), message.raw, message.createdAt.getTime());
  }

  /** Adds what only the store knew. */
  #fillIn(member: Member, known: Member | undefined): Member {
    const { guildId, id } = member;
    const full = known ? new Member(this.#client, guildId, { ...known.raw, ...member.raw }) : member;
    const members = this.#members?.get(guildId);
    // Something newer may have come in the meantime.
    if (members?.get(id) === member) members.set(id, full);
    return full;
  }

  async #writeChanged(member: Member, known: Member | undefined): Promise<void> {
    if (JSON.stringify(member.raw) !== JSON.stringify(known?.raw)) await this.#writeMember(member);
  }

  /** Remembers a member of whom Discord sent everything. */
  loadMember(guildId: string, raw: RawMember): Member {
    const { member } = this.setMember(guildId, raw);
    if (this.#members) void this.#store?.run(memberKey(guildId, member.id), () => this.#writeMember(member));
    return member;
  }

  #wants(member: Member): boolean {
    return !this.#memberFilter || this.#client.isMe(member.id) || this.#memberFilter(member);
  }

  /** Discord leaves some fields out of updates, so those are kept from before. */
  setMember(guildId: string, raw: Partial<RawMember> & Pick<RawMember, "user">): { member: Member; old: Member | undefined } {
    const old = this.membersOf(guildId).get(raw.user.id);
    const isMe = this.#client.isMe(raw.user.id);
    const member = new Member(this.#client, guildId, { ...(old ?? (isMe ? this.me(guildId) : undefined))?.raw, ...raw } as RawMember);
    if (isMe && this.guilds.has(guildId)) this.#me.set(guildId, member);
    if (this.#members && this.guilds.has(guildId)) this.#keepMember(inner(this.#members, guildId), member);
    return { member, old };
  }

  #keepMember(members: Map<string, Member>, member: Member): void {
    const keep = this.#wants(member);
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
    else if (this.#members && guildId) {
      const { member } = this.setMember(guildId, raw);
      void this.#store?.run(memberKey(guildId, member.id), async () => {
        const kept = await this.#readMember(guildId, member.id);
        await this.#writeChanged(this.#fillIn(member, kept), kept);
      });
    }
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
    void this.#store?.run(messageKey(message.channelId, message.id), () => this.#writeMessage(message));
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
    const { channels, threads, members = [], presences, voice_states, stage_instances, guild_scheduled_events, ...raw } = data;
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
      for (const member of members) if (this.#members || this.#client.isMe(member.user.id)) this.loadMember(raw.id, member);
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
    this.#me.delete(id);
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

function memberKey(guildId: string, id: string): string {
  return `aypa:member:${guildId}:${id}`;
}

function messageKey(channelId: string, id: string): string {
  return `aypa:message:${channelId}:${id}`;
}

/** The map in a map, made if there is none yet. */
function inner<T>(maps: Map<string, Map<string, T>>, key: string): Map<string, T> {
  let map = maps.get(key);
  if (!map) maps.set(key, (map = new Map()));
  return map;
}
