import { modalBody, type ModalOptions } from "../components/modal.js";
import { Message } from "../structures/message.js";
import { User } from "../structures/user.js";
import type {
  RawAttachment,
  RawCommandData,
  RawCommandInteraction,
  RawCommandOption,
  RawResolved,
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
  | RawRole
  | RawResolvedChannel
  | RawAttachment
  | undefined;

/** Someone used a slash command, or a user or message command. */
export class CommandInteraction extends ReplyableInteraction<RawCommandInteraction> {
  #options: Record<string, OptionValue> | undefined;

  /** The command's name, including subcommands: `"roll"` or `"tag add"`. */
  get commandName(): string {
    return commandPath(this.raw.data).name;
  }

  /** The values the user filled in, by option name. */
  get options(): Record<string, OptionValue> {
    if (!this.#options) {
      const { resolved } = this.raw.data;
      this.#options = Object.fromEntries(
        commandPath(this.raw.data).options.map((option) => [option.name, optionValue(option, resolved)]),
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

  /** Opens a form. This has to be the first response. Handle the result with `client.modal()`. */
  async showModal(modal: ModalOptions): Promise<void> {
    await this.respond(9, modalBody(modal));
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

function optionValue(option: RawCommandOption, resolved: RawResolved | undefined): OptionValue {
  const id = String(option.value);
  const user = resolved?.users?.[id];
  switch (option.type) {
    case 6:
      return user && new User(user);
    case 7:
      return resolved?.channels?.[id];
    case 8:
      return resolved?.roles?.[id];
    case 9:
      return user ? new User(user) : resolved?.roles?.[id];
    case 11:
      return resolved?.attachments?.[id];
    default:
      return option.value;
  }
}
