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
  /** The ID of the server. */
  guildId: string;
  /** All emojis the server has now. */
  emojis: Emoji[];
  /** Undefined if the server was not cached. */
  old: Emoji[] | undefined;
}

/** What server emojis and the bot's own emojis have in common. */
abstract class CustomEmoji {
  constructor(
    /** The data exactly as Discord sent it. */
    readonly raw: RawEmoji,
  ) {}

  /** The ID of the emoji. */
  get id(): string {
    return this.raw.id!;
  }

  /** The name of the emoji. */
  get name(): string {
    return this.raw.name ?? "";
  }

  /** Whether it moves. */
  get animated(): boolean {
    return this.raw.animated ?? false;
  }

  /** The link to the emoji. */
  get url(): string {
    return `https://cdn.discordapp.com/emojis/${this.id}.${this.animated ? "gif" : "png"}`;
  }

  /** Shows the emoji when put in a message. */
  toString(): string {
    return `<${this.animated ? "a" : ""}:${this.name}:${this.id}>`;
  }
}

/** A server's own emoji. */
export class Emoji extends CustomEmoji {
  readonly #client: Client;

  constructor(
    client: Client,
    /** The ID of the server. */
    readonly guildId: string,
    raw: RawEmoji,
  ) {
    super(raw);
    this.#client = client;
  }

  /** Changes the emoji. Only what you name changes. */
  async edit(options: EditEmojiOptions): Promise<Emoji> {
    const raw = await this.#client.rest.patch<RawEmoji>(`/guilds/${this.guildId}/emojis/${this.id}`, {
      body: { name: options.name, roles: options.roles },
      reason: options.reason,
    });
    return new Emoji(this.#client, this.guildId, raw);
  }

  /** Deletes the emoji. */
  async delete(reason?: string): Promise<void> {
    await this.#client.rest.delete(`/guilds/${this.guildId}/emojis/${this.id}`, { reason });
  }
}

/** An emoji that belongs to the bot, which can use it in every server. */
export class AppEmoji extends CustomEmoji {
  readonly #client: Client;
  readonly #list: string;

  /** @internal */
  constructor(client: Client, list: string, raw: RawEmoji) {
    super(raw);
    this.#client = client;
    this.#list = list;
  }

  /** Changes the emoji. Only what you name changes. */
  async edit({ name }: { name: string }): Promise<AppEmoji> {
    return new AppEmoji(this.#client, this.#list, await this.#client.rest.patch<RawEmoji>(`${this.#list}/${this.id}`, { body: { name } }));
  }

  /** Deletes the emoji. */
  async delete(): Promise<void> {
    await this.#client.rest.delete(`${this.#list}/${this.id}`);
  }
}

export function emojiCreateBody({ name, image, roles }: EmojiOptions): object {
  return { name, image: imageData(image), roles };
}
