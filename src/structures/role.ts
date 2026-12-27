import type { Client } from "../client.js";
import { AypaError } from "../errors.js";
import type { RawRole } from "../types/index.js";
import { imageData } from "./image.js";
import { type PermissionInput, resolvePermissions } from "./permissions.js";

export interface RoleOptions {
  name?: string;
  /**
   * For example `0x5865f2`. Two colors make a gradient, and "holographic" is Discord's own style. Both
   * need a server with enough boosts.
   */
  color?: number | readonly [number, number] | "holographic";
  /**
   * Shown next to the names of members: a unicode emoji ("👍"), or a PNG, JPEG, GIF or WebP image of up
   * to 256 KB. Null removes it. Needs a server with enough boosts.
   */
  icon?: string | Uint8Array | null;
  permissions?: PermissionInput;
  /** Show members with this role separately in the member list. */
  hoist?: boolean;
  /** Let everyone mention the role. */
  mentionable?: boolean;
  /** Shown in the server's audit log. */
  reason?: string;
}

/** The only colors Discord accepts for this style. */
const HOLOGRAPHIC = [11127295, 16759788, 16761760] as const;

/** A role in a server. */
export class Role {
  readonly #client: Client;

  constructor(
    client: Client,
    readonly guildId: string,
    /** The data exactly as Discord sent it. */
    readonly raw: RawRole,
  ) {
    this.#client = client;
  }

  get id(): string {
    return this.raw.id;
  }

  get name(): string {
    return this.raw.name;
  }

  /** The first color. 0 means none. */
  get color(): number {
    return this.raw.color;
  }

  /** All colors: one, two for a gradient, or three for the holographic style. */
  get colors(): number[] {
    const { primary_color, secondary_color, tertiary_color } = this.raw.colors;
    return [primary_color, secondary_color, tertiary_color].filter((color) => color !== null);
  }

  /** The unicode emoji next to the names of members. Null if there is none, or it is an image. */
  get emoji(): string | null {
    return this.raw.unicode_emoji ?? null;
  }

  /** The image next to the names of members. Null if there is none, or it is an emoji. */
  get iconURL(): string | null {
    const { id, icon } = this.raw;
    return icon ? `https://cdn.discordapp.com/role-icons/${id}/${icon}.png` : null;
  }

  /** Higher roles have higher numbers. */
  get position(): number {
    return this.raw.position;
  }

  /** Permission bitfield. Compare it with `Permissions`. */
  get permissions(): bigint {
    return BigInt(this.raw.permissions);
  }

  get hoist(): boolean {
    return this.raw.hoist;
  }

  get mentionable(): boolean {
    return this.raw.mentionable;
  }

  /** Whether the role belongs to a bot or integration, so it cannot be given to members. */
  get managed(): boolean {
    return this.raw.managed;
  }

  async edit(options: RoleOptions): Promise<Role> {
    const raw = await this.#client.rest.patch<RawRole>(`/guilds/${this.guildId}/roles/${this.id}`, {
      body: roleBody(options),
      reason: options.reason,
    });
    return new Role(this.#client, this.guildId, raw);
  }

  /** Moves the role right above another one. The bot can only move roles that are below its own highest role. */
  moveAbove(roleId: string, reason?: string): Promise<void> {
    return this.#move(roleId, 1, reason);
  }

  /** Moves the role right below another one. The bot can only move roles that are below its own highest role. */
  moveBelow(roleId: string, reason?: string): Promise<void> {
    return this.#move(roleId, 0, reason);
  }

  async delete(reason?: string): Promise<void> {
    await this.#client.rest.delete(`/guilds/${this.guildId}/roles/${this.id}`, { reason });
  }

  async #move(otherId: string, offset: 0 | 1, reason?: string): Promise<void> {
    const path = `/guilds/${this.guildId}/roles`;
    const roles = await this.#client.rest.get<RawRole[]>(path);
    // From the lowest to the highest. For the same position, Discord puts the older role higher.
    roles.sort((a, b) => a.position - b.position || (BigInt(a.id) < BigInt(b.id) ? 1 : -1));
    const order = roles.filter(({ id }) => id !== this.id);
    const other = order.findIndex(({ id }) => id === otherId);
    if (other < 0) throw new AypaError(`There is no other role with the ID "${otherId}" in this server`);
    if (otherId === this.guildId && !offset) throw new AypaError("No role can be below @everyone");
    const self = roles.find(({ id }) => id === this.id);
    if (!self) throw new AypaError("This role was deleted");
    order.splice(other + offset, 0, self);
    // Positions can have gaps or repeat. Gaps stay, so that roles the bot may not be allowed to touch keep their place.
    let last = -1;
    const slots = roles.map(({ position }) => (last = Math.max(position, last + 1)));
    const body = order.flatMap(({ id, position }, i) => (position === slots[i] ? [] : [{ id, position: slots[i] }]));
    if (body.length) await this.#client.rest.patch(path, { body, reason });
  }

  /** Mentions the role when put in a message. */
  toString(): string {
    return `<@&${this.id}>`;
  }
}

export function roleBody({ reason: _, permissions, color, icon, ...body }: RoleOptions): object {
  return {
    ...body,
    permissions: permissions === undefined ? undefined : String(resolvePermissions(permissions)),
    colors: color === undefined ? undefined : colorsBody(color),
    // Each of the two replaces the other.
    ...(icon !== undefined && {
      icon: icon instanceof Uint8Array ? imageData(icon) : null,
      unicode_emoji: typeof icon === "string" ? icon : null,
    }),
  };
}

function colorsBody(color: NonNullable<RoleOptions["color"]>): RawRole["colors"] {
  const [primary, secondary = null, tertiary = null] =
    color === "holographic" ? HOLOGRAPHIC : typeof color === "number" ? [color] : color;
  return { primary_color: primary, secondary_color: secondary, tertiary_color: tertiary };
}
