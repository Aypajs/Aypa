import type { Client } from "../client.js";
import type { RawRole } from "../types/index.js";
import { type PermissionInput, resolvePermissions } from "./permissions.js";

export interface RoleOptions {
  name?: string;
  /** For example `0x5865f2`. */
  color?: number;
  permissions?: PermissionInput;
  /** Show members with this role separately in the member list. */
  hoist?: boolean;
  /** Let everyone mention the role. */
  mentionable?: boolean;
  /** Shown in the server's audit log. */
  reason?: string;
}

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

  get color(): number {
    return this.raw.color;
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

  async delete(reason?: string): Promise<void> {
    await this.#client.rest.delete(`/guilds/${this.guildId}/roles/${this.id}`, { reason });
  }

  /** Mentions the role when put in a message. */
  toString(): string {
    return `<@&${this.id}>`;
  }
}

export function roleBody({ reason: _, permissions, ...body }: RoleOptions): object {
  return { ...body, permissions: permissions === undefined ? undefined : String(resolvePermissions(permissions)) };
}
