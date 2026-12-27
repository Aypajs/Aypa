import type { Client } from "../client.js";
import type { RawEmoji } from "../types/index.js";
import { imageData } from "./image.js";

export interface EmojiOptions {
  /** Letters, numbers and underscores. */
  name: string;
  /** A PNG, JPEG, GIF or WebP image of up to 256 KB. */
  image: Uint8Array;
  /** Only members with one of these role IDs can use it. */
  roles?: readonly string[];
  /** Shown in the server's audit log. */
  reason?: string;
}

export type EditEmojiOptions = Partial<Omit<EmojiOptions, "image">>;

/** The emojis of a server were changed. */
export interface EmojiChange {
  guildId: string;
  emojis: Emoji[];
  /** Undefined if the server was not cached. */
  old: Emoji[] | undefined;
}

/** A server's own emoji. */
export class Emoji {
  readonly #client: Client;

  constructor(
    client: Client,
    readonly guildId: string,
    /** The data exactly as Discord sent it. */
    readonly raw: RawEmoji,
  ) {
    this.#client = client;
  }

  get id(): string {
    return this.raw.id!;
  }

  get name(): string {
    return this.raw.name ?? "";
  }

  get animated(): boolean {
    return this.raw.animated ?? false;
  }

  get url(): string {
    return `https://cdn.discordapp.com/emojis/${this.id}.${this.animated ? "gif" : "png"}`;
  }

  async edit(options: EditEmojiOptions): Promise<Emoji> {
    const raw = await this.#client.rest.patch<RawEmoji>(this.#path, {
      body: { name: options.name, roles: options.roles },
      reason: options.reason,
    });
    return new Emoji(this.#client, this.guildId, raw);
  }

  async delete(reason?: string): Promise<void> {
    await this.#client.rest.delete(this.#path, { reason });
  }

  /** Shows the emoji when put in a message. */
  toString(): string {
    return `<${this.animated ? "a" : ""}:${this.name}:${this.id}>`;
  }

  get #path(): string {
    return `/guilds/${this.guildId}/emojis/${this.id}`;
  }
}

export function emojiCreateBody({ name, image, roles }: EmojiOptions): object {
  return { name, image: imageData(image), roles };
}
