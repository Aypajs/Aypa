import type { Client } from "./client.js";
import { Channel } from "./structures/channel.js";
import { Guild } from "./structures/guild.js";
import { Role } from "./structures/role.js";
import type { GatewayEvents, RawChannel, RawGuild, RawRole } from "./types/index.js";

/** Remembers servers, channels and roles. Members and messages are left out, as they need the most memory. */
export class Cache {
  readonly guilds = new Map<string, Guild>();
  readonly channels = new Map<string, Channel>();
  readonly #client: Client;
  readonly #enabled: boolean;

  constructor(client: Client, enabled: boolean) {
    this.#client = client;
    this.#enabled = enabled;
  }

  /** Forgets every server that is not in the list. */
  keepGuilds(ids: ReadonlySet<string>): void {
    for (const id of this.guilds.keys()) if (!ids.has(id)) this.removeGuild(id);
  }

  addGuild(data: GatewayEvents["GUILD_CREATE"]): Guild {
    // Taken out, so that large servers do not stay in memory with all their members.
    const { channels, threads, members, presences, voice_states, stage_instances, guild_scheduled_events, ...raw } = data;
    this.removeGuild(raw.id);
    const own = new Map<string, Channel>();
    const guild = new Guild(this.#client, raw, own, raw.member_count);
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
    const guild = new Guild(this.#client, raw, old?.channels, old?.memberCount);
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
    }
    return channel;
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
