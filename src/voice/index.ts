/**
 * The plugin for playing audio.
 *
 * @module aypa/voice
 */
import type { Client } from "../client.js";
import { AypaError } from "../errors.js";
import type { Plugin } from "../plugin.js";
import type { Channel } from "../structures/channel.js";
import { loadDavey } from "./dave.js";
import { Player } from "./player.js";

export type { ListenOptions } from "./listener.js";
export { type LoopMode, Player, type PlayerEvents, Track, type TrackOptions } from "./player.js";
export type { AudioSource } from "./source.js";

export interface VoiceOptions {
  /** Where the FFmpeg program is, if it is not installed for the whole computer. Default: "ffmpeg". */
  ffmpeg?: string;
}

export interface JoinOptions {
  /** Default: false. */
  muted?: boolean;
  /**
   * Hear other people, for `listen()`, `record()` and the "speakStart" event. Otherwise Discord shows
   * the bot as deafened. Ask people before you record them. Default: false.
   */
  listen?: boolean;
}

/** Lets a bot play audio in voice channels, and listen. */
export class Voice {
  readonly #client: Client;
  readonly #ffmpeg: string;
  readonly #players = new Map<string, Player>();
  readonly #joining = new Map<string, Promise<Player>>();
  /** How often the client was closed, because it can connect again. */
  #closes = 0;

  /** @internal */
  constructor(client: Client, { ffmpeg = "ffmpeg" }: VoiceOptions) {
    this.#client = client;
    this.#ffmpeg = ffmpeg;
    client.on("raw", (packet) => {
      if (packet.t === "VOICE_STATE_UPDATE" && packet.d.guild_id && client.isMe(packet.d.user_id)) {
        this.#players.get(packet.d.guild_id)?.connection.state(packet.d);
      } else if (packet.t === "VOICE_SERVER_UPDATE") {
        this.#players.get(packet.d.guild_id)?.connection.server(packet.d);
      } else if (packet.t === "READY") {
        for (const { id } of packet.d.guilds) this.#players.get(id)?.connection.rejoin();
      }
    });
  }

  /** The voice channels that the bot is in, by server ID. */
  get players(): ReadonlyMap<string, Player> {
    return this.#players;
  }

  /** The player in a server, if the bot is in a voice channel there. */
  get(guildId: string): Player | undefined {
    return this.#players.get(guildId);
  }

  /**
   * Joins a voice or stage channel. If the bot is in another one on this server, it moves and keeps
   * playing. Needs the `Connect` and `Speak` permissions.
   */
  async join(channel: Channel, options: JoinOptions = {}): Promise<Player> {
    const { id: channelId, guildId, type } = channel;
    if (!guildId || (type !== "voice" && type !== "stage")) throw new AypaError("Bots can only join voice and stage channels in servers");
    const joining = this.#joining.get(guildId);
    // Two joins at once would get in each other's way.
    if (joining) {
      await joining.catch(() => {});
      return this.join(channel, options);
    }
    const existing = this.#players.get(guildId);
    if (existing) {
      if (existing.channelId !== channelId) await existing.connection.move(channelId);
      if (options.muted !== undefined) existing.setMuted(options.muted);
      if (options.listen !== undefined) existing.setListening(options.listen);
      return existing;
    }
    const { muted = false, listen = false } = options;
    const closes = this.#closes;
    const start = async (): Promise<Player> => {
      const davey = await loadDavey();
      if (closes !== this.#closes) throw new AypaError("The client was closed");
      const player: Player = new Player(this.#client, davey, guildId, { channelId, muted, listen }, this.#ffmpeg, () => {
        if (this.#players.get(guildId) === player) this.#players.delete(guildId);
      });
      this.#players.set(guildId, player);
      await player.connection.join();
      return player;
    };
    const joined = start();
    this.#joining.set(guildId, joined);
    try {
      return await joined;
    } finally {
      if (this.#joining.get(guildId) === joined) this.#joining.delete(guildId);
    }
  }

  /** @internal */
  close(): void {
    this.#closes++;
    for (const player of [...this.#players.values()]) player.leave();
  }
}

/**
 * Lets a bot play audio in voice channels, and listen: `const audio = client.use(voice())`. Needs the
 * `guildVoiceStates` intent and the package `@snazzah/davey`, and FFmpeg for most formats.
 */
export function voice(options: VoiceOptions = {}): Plugin<Voice> {
  let result: Voice | undefined;
  return {
    name: "voice",
    setup(client) {
      if (!client.hasIntent("guildVoiceStates")) throw new AypaError('Voice needs the "guildVoiceStates" intent');
      return (result = new Voice(client, options));
    },
    close: () => result?.close(),
  };
}
