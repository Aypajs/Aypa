import { modalBody, type ModalOptions } from "../components/modal.js";
import { Channel } from "../structures/channel.js";
import { Member } from "../structures/member.js";
import { Message } from "../structures/message.js";
import { Role } from "../structures/role.js";
import { User } from "../structures/user.js";
import type {
  RawAttachment,
  RawChannel,
  RawCommandData,
  RawCommandInteraction,
  RawCommandOption,
  RawResolvedChannel,
  RawRole,
} from "../types/index.js";
import { ReplyableInteraction } from "./base.js";

/** A value a user filled in for a command option. */
export type OptionValue =
  | string
  | number
  | boolean
  | User
  | Role
  | Channel
  | RawAttachment
  | undefined;

/** Someone used a slash command, or a user or message command. */
export class CommandInteraction extends ReplyableInteraction<RawCommandInteraction> {
  #options: Record<string, OptionValue> | undefined;

  /** The command's name, including subcommands: `"roll"` or `"tag add"`. */
  get commandName(): string {
    return commandPath(this.raw.data).name;
  }

  /** The values the user filled in, by option name. Use `getMember()` for the server profile of a user. */
  get options(): Record<string, OptionValue> {
    if (!this.#options) {
      this.#options = Object.fromEntries(
        commandPath(this.raw.data).options.map((option) => [option.name, this.#value(option)]),
      );
    }
    return this.#options;
  }

  /** The user or message that a user or message command was used on. */
  get target(): User | Message | undefined {
    const { type, target_id: id = "", resolved } = this.raw.data;
    const user = type === 2 && resolved?.users?.[id];
    const message = type === 3 && resolved?.messages?.[id];
    if (user) return new User(user);
    return message ? this.wrap(message) : undefined;
  }

  /** The server profile of a user in the options or target. Undefined if they are not in the server. */
  getMember(userId: string): Member | undefined {
    const { members, users } = this.raw.data.resolved ?? {};
    const member = members?.[userId];
    const user = users?.[userId];
    const guildId = this.raw.guild_id;
    return member && user && guildId ? new Member(this.context.client, guildId, { ...member, user }) : undefined;
  }

  /** Opens a form. This has to be the first response. Handle the result with `client.modal()`. */
  async showModal(modal: ModalOptions): Promise<void> {
    await this.respond(9, modalBody(modal));
  }

  #value(option: RawCommandOption): OptionValue {
    const id = String(option.value);
    const { users, roles, channels, attachments } = this.raw.data.resolved ?? {};
    const user = users?.[id];
    switch (option.type) {
      case 6:
        return user && new User(user);
      case 7:
        return this.#channel(channels?.[id]);
      case 8:
        return this.#role(roles?.[id]);
      case 9:
        return user ? new User(user) : this.#role(roles?.[id]);
      case 11:
        return attachments?.[id];
      default:
        return option.value;
    }
  }

  #role(raw: RawRole | undefined): Role | undefined {
    return raw && new Role(this.context.client, this.raw.guild_id ?? "", raw);
  }

  /** Interactions only include a channel's basic details, so the cached channel is better. */
  #channel(raw: RawResolvedChannel | undefined): Channel | undefined {
    if (!raw) return undefined;
    const cached = this.context.client.channels.get(raw.id);
    return cached ?? new Channel(this.context.client, { ...raw, guild_id: this.raw.guild_id } as RawChannel);
  }
}

/** Follows subcommands down to the full command name and the options that were filled in. */
export function commandPath(data: RawCommandData): { name: string; options: RawCommandOption[] } {
  const names = [data.name];
  let options = data.options ?? [];
  // 1 is a subcommand, 2 is a group of them.
  while (options[0]?.type === 1 || options[0]?.type === 2) {
    names.push(options[0].name);
    options = options[0].options ?? [];
  }
  return { name: names.join(" "), options };
}
