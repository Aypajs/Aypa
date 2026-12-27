import type { Client } from "./client.js";
import { Channel } from "./structures/channel.js";
import type { Emoji } from "./structures/emoji.js";
import { Guild } from "./structures/guild.js";
import { Role } from "./structures/role.js";
import type { Sticker } from "./structures/sticker.js";
import { VoiceState } from "./structures/voice.js";
import type { GatewayEvents, RawChannel, RawEmoji, RawGuild, RawRole, RawSticker, RawVoiceState } from "./types/index.js";

/** Remembers servers, channels, roles and who is in a voice channel. Members and messages are left out, as they need the most memory. */
export class Cache {
  readonly guilds = new Map<string, Guild>();
  readonly channels = new Map<string, Channel>();
  readonly #client: Client;
  readonly #enabled: boolean;
  /** Whether Discord tells us when voice states change. */
  readonly #voice: boolean;

  constructor(client: Client, enabled: boolean, voice: boolean) {
    this.#client = client;
    this.#enabled = enabled;
    this.#voice = voice;
  }

  addGuild(data: GatewayEvents["GUILD_CREATE"]): Guild {
    // Taken out, so that large servers do not stay in memory with all their members.
    const { channels, threads, members, presences, voice_states, stage_instances, guild_scheduled_events, ...raw } = data;
    this.removeGuild(raw.id);
    const own = new Map<string, Channel>();
    const voice = new Map<string, VoiceState>();
    for (const { member: _, ...state } of this.#voice ? voice_states : []) {
      voice.set(state.user_id, new VoiceState(this.#client, raw.id, state));
    }
    const guild = new Guild(this.#client, raw, own, raw.member_count, voice);
    for (const channel of [...channels, ...threads]) {
      own.set(channel.id, new Channel(this.#client, { ...channel, guild_id: raw.id }));
    }
    if (this.#enabled) {
      this.guilds.set(raw.id, guild);
      for (const [id, channel] of own) this.channels.set(id, channel);
    }
    return guild;
  }

  updateGuild(raw: RawGuild): Guild {
    const old = this.guilds.get(raw.id);
    const guild = new Guild(this.#client, raw, old?.channels, old?.memberCount, old?.voiceStates);
    if (old) this.guilds.set(raw.id, guild);
    return guild;
  }

  removeGuild(id: string): Guild | undefined {
    const guild = this.guilds.get(id);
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
    const siblings = this.#channelsOf(raw.guild_id);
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
    const guild = this.guilds.get(guildId);
    const old = guild?.emojis;
    if (guild) guild.raw.emojis = emojis;
    return old;
  }

  /** Returns the stickers from before, if the server is cached. */
  setStickers(guildId: string, stickers: RawSticker[]): Sticker[] | undefined {
    const guild = this.guilds.get(guildId);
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
