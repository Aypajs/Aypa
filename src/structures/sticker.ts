import type { Client } from "../client.js";
import { AypaError } from "../errors.js";
import type { RawSticker, RawStickerPack } from "../types/index.js";

export interface StickerOptions {
  /** 2 to 30 characters. */
  name: string;
  /** The name of an emoji that fits the sticker, such as "wave". Discord suggests the sticker for it. */
  emoji: string;
  /** A PNG, APNG or GIF image of 320 by 320 pixels and up to 512 KB. */
  image: Uint8Array;
  /** 2 to 100 characters. */
  description?: string | null;
  /** Shown in the server's audit log. */
  reason?: string;
}

export type EditStickerOptions = Partial<Omit<StickerOptions, "image">>;

/** A sticker in a message. */
export interface MessageSticker {
  /** The ID of the sticker. */
  id: string;
  /** The name of the sticker. */
  name: string;
  /** The link to the sticker. */
  url: string;
}

/** The stickers of a server were changed. */
export interface StickerChange {
  /** The ID of the server. */
  guildId: string;
  /** All stickers the server has now. */
  stickers: Sticker[];
  /** Undefined if the server was not cached. */
  old: Sticker[] | undefined;
}

const LOTTIE = 3;
const GIF = 4;

/** A server's own sticker. Send it with `stickerIds: [sticker.id]`. */
export class Sticker {
  readonly #client: Client;

  constructor(
    client: Client,
    /** The ID of the server. */
    readonly guildId: string,
    /** The data exactly as Discord sent it. */
    readonly raw: RawSticker,
  ) {
    this.#client = client;
  }

  /** The ID of the sticker. */
  get id(): string {
    return this.raw.id;
  }

  /** The name of the sticker. */
  get name(): string {
    return this.raw.name;
  }

  /** The description of the sticker. */
  get description(): string | null {
    return this.raw.description || null;
  }

  /** The name of the emoji it is suggested for, such as "wave". */
  get emoji(): string {
    return this.raw.tags;
  }

  /** The link to the sticker. */
  get url(): string {
    return stickerURL(this.raw);
  }

  /** Changes the sticker. Only what you name changes. */
  async edit({ name, description, emoji, reason }: EditStickerOptions): Promise<Sticker> {
    const raw = await this.#client.rest.patch<RawSticker>(this.#path, { body: { name, description, tags: emoji }, reason });
    return new Sticker(this.#client, this.guildId, raw);
  }

  /** Deletes the sticker. */
  async delete(reason?: string): Promise<void> {
    await this.#client.rest.delete(this.#path, { reason });
  }

  get #path(): string {
    return `/guilds/${this.guildId}/stickers/${this.id}`;
  }
}

/** A sticker that Discord has for everyone. Send it with `stickerIds: [sticker.id]`. */
export interface PackSticker {
  /** The ID of the sticker. */
  id: string;
  /** The name of the sticker. */
  name: string;
  /** The description of the sticker. */
  description: string | null;
  /** The link to the sticker. Many of them are animations in the Lottie format, which ends with `.json`. */
  url: string;
}

/** Stickers from Discord that belong together. */
export interface StickerPack {
  /** The ID of the pack. */
  id: string;
  /** The name of the pack. */
  name: string;
  /** The description of the pack. */
  description: string;
  /** What is in it. */
  stickers: PackSticker[];
  /** The data exactly as Discord sent it. */
  raw: RawStickerPack;
}

export function readStickerPack(raw: RawStickerPack): StickerPack {
  const { id, name, description } = raw;
  const stickers = raw.stickers.map((sticker) => ({ id: sticker.id, name: sticker.name, description: sticker.description || null, url: stickerURL(sticker) }));
  return { id, name, description, stickers, raw };
}

export function stickerURL({ id, format_type: format }: Pick<RawSticker, "id" | "format_type">): string {
  if (format === GIF) return `https://media.discordapp.net/stickers/${id}.gif`;
  return `https://cdn.discordapp.com/stickers/${id}.${format === LOTTIE ? "json" : "png"}`;
}

/** Unlike other endpoints, this one takes plain form fields instead of JSON. */
export function stickerForm({ name, description, emoji, image }: StickerOptions): FormData {
  const type = ({ 0x89: "png", 0x47: "gif" } as Record<number, string>)[image[0] ?? 0];
  if (!type) throw new AypaError("The sticker has to be a PNG, APNG or GIF file");
  const form = new FormData();
  form.set("name", name);
  form.set("description", description ?? "");
  form.set("tags", emoji);
  form.set("file", new Blob([image as Uint8Array<ArrayBuffer>], { type: `image/${type}` }), `sticker.${type}`);
  return form;
}
