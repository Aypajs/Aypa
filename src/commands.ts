import type { APIAttachment, APIInteractionDataResolvedChannel, APIRole } from "discord-api-types/v10";
import { AypaError } from "./errors.js";
import { choiceBody, type AutocompleteInteraction, type Choice, type CommandInteraction } from "./interaction.js";
import type { Message } from "./message.js";
import type { User } from "./user.js";

const OPTION_TYPES = {
  string: 3,
  integer: 4,
  boolean: 5,
  user: 6,
  channel: 7,
  role: 8,
  mentionable: 9,
  number: 10,
  attachment: 11,
} as const;

/** Returns suggestions for what the user has typed so far. */
export type Autocomplete<T> = (
  text: string,
  interaction: AutocompleteInteraction,
) => readonly Choice<T>[] | Promise<readonly Choice<T>[]>;

interface OptionBase {
  description: string;
  /** Default: false. */
  required?: boolean;
}

export interface StringOption extends OptionBase {
  type: "string";
  /** The only values the user can pick, up to 25. */
  choices?: readonly Choice<string>[];
  autocomplete?: Autocomplete<string>;
  minLength?: number;
  maxLength?: number;
}

export interface NumberOption extends OptionBase {
  /** "integer" only accepts whole numbers. */
  type: "integer" | "number";
  /** The only values the user can pick, up to 25. */
  choices?: readonly Choice<number>[];
  autocomplete?: Autocomplete<number>;
  min?: number;
  max?: number;
}

export interface ChannelOption extends OptionBase {
  type: "channel";
  /** Discord's channel type numbers, e.g. `[0]` for text channels. */
  channelTypes?: readonly number[];
}

export interface OtherOption extends OptionBase {
  type: "boolean" | "user" | "role" | "mentionable" | "attachment";
}

export type CommandOption = StringOption | NumberOption | ChannelOption | OtherOption;

interface OptionTypes {
  string: string;
  integer: number;
  number: number;
  boolean: boolean;
  user: User;
  channel: APIInteractionDataResolvedChannel;
  role: APIRole;
  mentionable: User | APIRole;
  attachment: APIAttachment;
}

type ValueOf<O extends CommandOption> = O extends { choices: readonly (infer C)[] }
  ? C extends { value: infer V }
    ? V
    : C
  : OptionTypes[O["type"]];

/** The values a command handler receives for its options. */
export type OptionValues<O extends Record<string, CommandOption>> = {
  [K in keyof O]: O[K] extends { required: true } ? ValueOf<O[K]> : ValueOf<O[K]> | undefined;
};

interface CommandSettings {
  /** Who sees the command at first, as a permission bitfield. Server admins can change this. */
  defaultMemberPermissions?: bigint;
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

interface OptionBody {
  type: number;
  name: string;
  description: string;
  options?: OptionBody[];
}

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
    const input = type === "slash" ? interaction.options : interaction.target;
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

function settingsBody({ defaultMemberPermissions, guildOnly = false, nsfw = false }: CommandSettings) {
  return {
    default_member_permissions: defaultMemberPermissions === undefined ? null : String(defaultMemberPermissions),
    contexts: guildOnly ? [0] : undefined,
    nsfw,
  };
}

function optionsBody(options: Record<string, CommandOption> = {}): OptionBody[] {
  return Object.entries(options)
    .map(([name, option]) => ({
      type: OPTION_TYPES[option.type],
      name,
      description: option.description,
      required: option.required ?? false,
      ...("choices" in option && { choices: option.choices?.map(choiceBody) }),
      ...("autocomplete" in option && { autocomplete: option.autocomplete !== undefined }),
      ...(option.type === "string" && { min_length: option.minLength, max_length: option.maxLength }),
      ...((option.type === "integer" || option.type === "number") && { min_value: option.min, max_value: option.max }),
      ...(option.type === "channel" && { channel_types: option.channelTypes }),
    }))
    .sort((a, b) => Number(b.required) - Number(a.required));
}
