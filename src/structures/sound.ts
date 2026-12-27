import type { Client } from "../client.js";
import { emojiBody, emojiName } from "../components/emoji.js";
import { AypaError } from "../errors.js";
import type { RawSound } from "../types/index.js";

export interface SoundOptions {
  /** 2 to 32 characters. */
  name: string;
  /** An MP3 or OGG file of up to 512 KB and 5.2 seconds. */
  audio: Uint8Array;
  /** From 0 to 1. Default: 1. */
  volume?: number;
  /** A unicode emoji ("👍") or a custom one ("name:id"). */
  emoji?: string | null;
  /** Shown in the server's audit log. */
  reason?: string;
}

export type EditSoundOptions = Partial<Omit<SoundOptions, "audio">>;

/** A sound that was deleted. */
export interface DeletedSound {
  /** The ID of the sound. */
  id: string;
  /** The ID of the server. */
  guildId: string;
}

/** A sound of a server's soundboard, or one that Discord has for everyone. */
export class Sound {
  readonly #client: Client;

  constructor(
    client: Client,
    /** The data exactly as Discord sent it. */
    readonly raw: RawSound,
  ) {
    this.#client = client;
  }

  /** The ID of the sound. */
  get id(): string {
    return this.raw.sound_id;
  }

  /** Null for Discord's own sounds. */
  get guildId(): string | null {
    return this.raw.guild_id ?? null;
  }

  /** The name of the sound. */
  get name(): string {
    return this.raw.name;
  }

  /** From 0 to 1. */
  get volume(): number {
    return this.raw.volume;
  }

  /** The same format the options take. Null if it has none. */
  get emoji(): string | null {
    const { emoji_id: id, emoji_name: name } = this.raw;
    return id || name ? emojiName({ id, name }) : null;
  }

  /** The audio file. */
  get url(): string {
    return `https://cdn.discordapp.com/soundboard-sounds/${this.id}`;
  }

  /** Does not work on Discord's own sounds. */
  async edit({ reason, ...options }: EditSoundOptions): Promise<Sound> {
    return new Sound(this.#client, await this.#client.rest.patch<RawSound>(this.#path, { body: soundBody(options), reason }));
  }

  /** Does not work on Discord's own sounds. */
  async delete(reason?: string): Promise<void> {
    await this.#client.rest.delete(this.#path, { reason });
  }

  get #path(): string {
    if (!this.guildId) throw new AypaError("Discord's own sounds cannot be changed");
    return `/guilds/${this.guildId}/soundboard-sounds/${this.id}`;
  }
}

export function soundBody({ name, audio, volume, emoji }: Partial<SoundOptions>): object {
  const own = emojiBody(emoji ?? undefined);
  return {
    name,
    sound: audio && audioData(audio),
    volume,
    ...(emoji !== undefined && { emoji_id: own?.id ?? null, emoji_name: own && !own.id ? own.name : null }),
  };
}

function audioData(audio: Uint8Array): string {
  // OGG files start with "OggS". MP3 files start with "ID3", or with the 11 set bits of their first frame.
  const [a = 0, b = 0] = audio;
  const type = a === 0x4f && b === 0x67 ? "ogg" : (a === 0x49 && b === 0x44) || (a === 0xff && b >= 0xe0) ? "mpeg" : undefined;
  if (!type) throw new AypaError("The sound has to be an MP3 or OGG file");
  return `data:audio/${type};base64,${Buffer.from(audio).toString("base64")}`;
}
