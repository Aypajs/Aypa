import type { Client } from "../client.js";
import { segment } from "../rest/route.js";
import type { RawGuildTemplate } from "../types/index.js";
import { User } from "./user.js";

export interface TemplateOptions {
  /** Up to 100 characters. */
  name: string;
  /** Up to 120 characters. */
  description?: string | null;
}

/** A copy of a server's channels, roles and settings, that people can make a new server from. */
export class Template {
  readonly #client: Client;

  constructor(
    client: Client,
    /** The data exactly as Discord sent it. */
    readonly raw: RawGuildTemplate,
  ) {
    this.#client = client;
  }

  /** The part of the link after `discord.new/`. */
  get code(): string {
    return this.raw.code;
  }

  /** Opens Discord with the form for a new server. */
  get url(): string {
    return `https://discord.new/${this.code}`;
  }

  /** The name of the template. */
  get name(): string {
    return this.raw.name;
  }

  /** The description of the template. */
  get description(): string | null {
    return this.raw.description || null;
  }

  /** How many servers were made from it. */
  get uses(): number {
    return this.raw.usage_count;
  }

  /** The server it was made from. */
  get guildId(): string {
    return this.raw.source_guild_id;
  }

  /** Who made it. */
  get creator(): User | null {
    return this.raw.creator ? new User(this.raw.creator) : null;
  }

  /** When it was made. */
  get createdAt(): Date {
    return new Date(this.raw.created_at);
  }

  /** When it was last made the same as the server. */
  get syncedAt(): Date {
    return new Date(this.raw.updated_at);
  }

  /** Whether the server was changed since then. */
  get outdated(): boolean {
    return this.raw.is_dirty ?? false;
  }

  /** Makes the template the same as the server is now. */
  async sync(): Promise<Template> {
    return new Template(this.#client, await this.#client.rest.put<RawGuildTemplate>(this.#path));
  }

  /** Changes the template. Only what you name changes. */
  async edit({ name, description }: Partial<TemplateOptions>): Promise<Template> {
    return new Template(this.#client, await this.#client.rest.patch<RawGuildTemplate>(this.#path, { body: { name, description } }));
  }

  /** Deletes the template. */
  async delete(): Promise<void> {
    await this.#client.rest.delete(this.#path);
  }

  get #path(): string {
    return `/guilds/${this.guildId}/templates/${segment(this.code)}`;
  }
}
