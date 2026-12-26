import { AypaError } from "../errors.js";
import type { AutocompleteInteraction } from "../interactions/autocomplete.js";
import type { CommandInteraction } from "../interactions/command.js";
import type { Message } from "../structures/message.js";
import { type PermissionInput, resolvePermissions } from "../structures/permissions.js";
import { User } from "../structures/user.js";
import { type CommandOption, type OptionBody, optionsBody, type OptionValues } from "./options.js";

interface CommandSettings {
  /** Who sees the command at first, as the permissions they need. Server admins can change this. */
  defaultMemberPermissions?: PermissionInput;
  /** Hide the command in direct messages. Default: false. */
  guildOnly?: boolean;
  /** Only allow the command in age-restricted channels. Default: false. */
  nsfw?: boolean;
}

export interface SlashCommand<O extends Record<string, CommandOption>> extends CommandSettings {
  type?: "slash";
  /** Lowercase. Use spaces for subcommands: "tag add". */
  name: string;
  description: string;
  /** Options by name. Discord shows required ones first. */
  options?: O & Record<string, CommandOption>;
  run(interaction: CommandInteraction, options: OptionValues<O>): unknown;
}

export interface UserCommand extends CommandSettings {
  /** Shown under Apps when right-clicking a user. */
  type: "user";
  name: string;
  run(interaction: CommandInteraction, user: User): unknown;
}

export interface MessageCommand extends CommandSettings {
  /** Shown under Apps when right-clicking a message. */
  type: "message";
  name: string;
  run(interaction: CommandInteraction, message: Message): unknown;
}

/** Any command, with the types of its options left out. */
type StoredCommand =
  | (Omit<SlashCommand<Record<string, CommandOption>>, "run"> & { run(interaction: CommandInteraction, options: never): unknown })
  | UserCommand
  | MessageCommand;

const TYPE_NUMBERS = { slash: 1, user: 2, message: 3 } as const;

interface CommandBody extends Partial<OptionBody> {
  type: number;
  name: string;
}

/** The commands a client knows about. */
export class Commands {
  readonly #commands = new Map<string, StoredCommand>();

  add(command: StoredCommand): void {
    const type = command.type ?? "slash";
    const key = `${type}:${command.name}`;
    if (this.#commands.has(key)) throw new AypaError(`The command "${command.name}" is already registered`);
    if (type === "slash") {
      const [root, ...path] = command.name.split(" ");
      if (path.length > 2) throw new AypaError(`"${command.name}" has too many parts. Discord allows up to three`);
      for (const other of this.#commands.values()) {
        if ((other.type ?? "slash") !== "slash" || other.name.split(" ")[0] !== root) continue;
        if (`${other.name} `.startsWith(`${command.name} `) || `${command.name} `.startsWith(`${other.name} `)) {
          throw new AypaError(`"${command.name}" and "${other.name}" cannot both be commands, because one contains the other`);
        }
        // Discord has these settings on the whole command, so a difference would be silently lost.
        if (JSON.stringify(settingsBody(other)) !== JSON.stringify(settingsBody(command))) {
          throw new AypaError(
            `"${command.name}" and "${other.name}" must have the same defaultMemberPermissions, guildOnly and nsfw settings`,
          );
        }
      }
    }
    this.#commands.set(key, command);
  }

  /** Runs the handler for an interaction, if there is one. */
  async run(interaction: CommandInteraction): Promise<void> {
    const type = (["slash", "user", "message"] as const)[interaction.raw.data.type - 1];
    const command = this.#commands.get(`${type}:${interaction.commandName}`);
    if (!command) return;
    const input = command.type === "user" || command.type === "message" ? interaction.target : slashInput(command.options, interaction);
    await command.run(interaction, input as never);
  }

  async autocomplete(interaction: AutocompleteInteraction): Promise<void> {
    const command = this.#commands.get(`slash:${interaction.commandName}`);
    const { name, value } = interaction.focused;
    const option = command && "options" in command ? command.options?.[name] : undefined;
    if (option && "autocomplete" in option && option.autocomplete) {
      await interaction.suggest(await option.autocomplete(value, interaction));
    }
  }

  /** The command list in the format Discord expects, with subcommands grouped together. */
  body(): CommandBody[] {
    const roots = new Map<string, CommandBody>();
    for (const command of this.#commands.values()) {
      const settings = settingsBody(command);
      if (command.type === "user" || command.type === "message") {
        roots.set(`${command.type}:${command.name}`, { type: TYPE_NUMBERS[command.type], name: command.name, ...settings });
        continue;
      }
      const path = command.name.split(" ");
      const leaf = { description: command.description, options: optionsBody(command.options) };
      if (path.length === 1) {
        roots.set(command.name, { type: 1, name: command.name, ...leaf, ...settings });
        continue;
      }
      const [rootName, ...rest] = path as [string, ...string[]];
      let root = roots.get(rootName);
      if (!root) roots.set(rootName, (root = { type: 1, name: rootName, description: `/${rootName}`, options: [], ...settings }));
      let siblings = root.options!;
      const name = rest.pop()!;
      if (rest[0]) {
        let group = siblings.find((o) => o.name === rest[0]);
        if (!group) siblings.push((group = { type: 2, name: rest[0], description: `/${rootName} ${rest[0]}`, options: [] }));
        siblings = group.options!;
      }
      siblings.push({ type: 1, name, ...leaf });
    }
    return [...roots.values()];
  }
}

/** Discord has no option type for members, so the users picked in those options are swapped here. */
function slashInput(options: Record<string, CommandOption> = {}, interaction: CommandInteraction) {
  return Object.fromEntries(
    Object.entries(interaction.options).map(([name, value]) => [
      name,
      options[name]?.type === "member" && value instanceof User ? interaction.getMember(value.id) : value,
    ]),
  );
}

function settingsBody({ defaultMemberPermissions, guildOnly = false, nsfw = false }: CommandSettings) {
  return {
    default_member_permissions: defaultMemberPermissions === undefined ? null : String(resolvePermissions(defaultMemberPermissions)),
    contexts: guildOnly ? [0] : undefined,
    nsfw,
  };
}
