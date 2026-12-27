import { AypaError, CooldownError, UserError } from "../errors.js";
import type { AutocompleteInteraction } from "../interactions/autocomplete.js";
import type { CommandInteraction } from "../interactions/command.js";
import type { Message } from "../structures/message.js";
import { type PermissionInput, resolvePermissions } from "../structures/permissions.js";
import { User } from "../structures/user.js";
import { type CommandOption, type OptionBody, optionsBody, type OptionValues } from "./options.js";

/** The languages Discord is available in. */
export type Locale =
  | "id" | "da" | "de" | "en-GB" | "en-US" | "es-ES" | "es-419" | "fr" | "hr" | "it" | "lt" | "hu" | "nl" | "no" | "pl"
  | "pt-BR" | "ro" | "fi" | "sv-SE" | "vi" | "tr" | "cs" | "el" | "bg" | "ru" | "uk" | "hi" | "th" | "zh-CN" | "ja"
  | "zh-TW" | "ko";

/** A text in other languages. People with another language see the normal one. */
export type Translations = { readonly [L in Locale]?: string };

/**
 * Decides whether a command runs. Return true to go on, or a text that tells the person why not.
 * False shows them a standard text.
 */
export type CommandCheck = (interaction: CommandInteraction) => boolean | string | Promise<boolean | string>;

export interface Cooldown {
  seconds: number;
  /** Who has to wait: the person, everyone in the channel, or everyone in the server. Default: "user". */
  per?: "user" | "channel" | "guild";
}

interface CommandSettings {
  /** Who sees the command at first, as the permissions they need. Server admins can change this. */
  defaultMemberPermissions?: PermissionInput;
  /** Hide the command in direct messages. Default: false. */
  guildOnly?: boolean;
  /** Only allow the command in age-restricted channels. Default: false. */
  nsfw?: boolean;
  /**
   * Let people add the bot to their own account and use the command everywhere: in servers without
   * the bot, and in all direct messages and group chats. Default: false.
   */
  userInstall?: boolean;
  /** The name in other languages. For subcommands, translate all parts: `"tag add"` and `"etikett neu"`. */
  nameTranslations?: Translations;
  /** Run one after another before the command. It only runs if all of them return true. */
  checks?: readonly CommandCheck[];
  /** How long to wait before using the command again, in seconds. Forgotten when the bot restarts. */
  cooldown?: number | Cooldown;
}

export interface SlashCommand<O extends Record<string, CommandOption>> extends CommandSettings {
  type?: "slash";
  /** Lowercase. Use spaces for subcommands: "tag add". */
  name: string;
  description: string;
  descriptionTranslations?: Translations;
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
  /** When each cooldown ends, by command and then by who has to wait. The first ones end first. */
  readonly #cooldowns = new Map<StoredCommand, Map<string, number>>();

  add(command: StoredCommand): void {
    const type = command.type ?? "slash";
    const key = `${type}:${command.name}`;
    if (this.#commands.has(key)) throw new AypaError(`The command "${command.name}" is already registered`);
    const { cooldown } = command;
    const seconds = typeof cooldown === "object" ? cooldown.seconds : cooldown;
    if (seconds !== undefined && !(seconds > 0)) throw new AypaError(`The cooldown of "${command.name}" has to be above 0, got ${seconds}`);
    if (type === "slash") {
      const [root, ...path] = command.name.split(" ");
      if (path.length > 2) throw new AypaError(`"${command.name}" has too many parts. Discord allows up to three`);
      for (const name of Object.values(command.nameTranslations ?? {})) {
        if (name.split(" ").length !== path.length + 1) {
          throw new AypaError(`"${name}" must have as many parts as "${command.name}", which it translates`);
        }
      }
      for (const other of this.#commands.values()) {
        if ((other.type ?? "slash") !== "slash" || other.name.split(" ")[0] !== root) continue;
        if (`${other.name} `.startsWith(`${command.name} `) || `${command.name} `.startsWith(`${other.name} `)) {
          throw new AypaError(`"${command.name}" and "${other.name}" cannot both be commands, because one contains the other`);
        }
        // Discord has these settings on the whole command, so a difference would be silently lost.
        if (JSON.stringify(settingsBody(other)) !== JSON.stringify(settingsBody(command))) {
          throw new AypaError(
            `"${command.name}" and "${other.name}" must have the same defaultMemberPermissions, guildOnly, userInstall and nsfw settings`,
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
    for (const check of command.checks ?? []) {
      const result = await check(interaction);
      if (result !== true) throw new UserError(result || "You cannot use this command.");
    }
    if (command.cooldown) this.#cool(command, command.cooldown, interaction);
    await command.run(interaction, input as never);
  }

  /** Starts a cooldown, or throws if there already is one. */
  #cool(command: StoredCommand, cooldown: number | Cooldown, { user, channelId, guildId }: CommandInteraction): void {
    const { seconds, per = "user" } = typeof cooldown === "number" ? { seconds: cooldown } : cooldown;
    const key = { user: user.id, channel: channelId, guild: guildId }[per] ?? user.id;
    let ends = this.#cooldowns.get(command);
    if (!ends) this.#cooldowns.set(command, (ends = new Map()));
    const now = performance.now();
    for (const [other, end] of ends) {
      if (end > now) break;
      ends.delete(other);
    }
    const end = ends.get(key);
    if (end !== undefined) throw new CooldownError(end - now);
    ends.set(key, now + seconds * 1000);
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
  body(global = true): CommandBody[] {
    const roots = new Map<string, CommandBody>();
    for (const command of this.#commands.values()) {
      const settings = settingsBody(command);
      // Discord only has these for commands that are not limited to one server.
      if (!global) {
        delete settings.contexts;
        delete settings.integration_types;
      }
      if (command.type === "user" || command.type === "message") {
        roots.set(`${command.type}:${command.name}`, { type: TYPE_NUMBERS[command.type], name: command.name, name_localizations: command.nameTranslations, ...settings });
        continue;
      }
      const path = command.name.split(" ");
      const leaf = {
        description: command.description,
        description_localizations: command.descriptionTranslations,
        options: optionsBody(command.options),
      };
      if (path.length === 1) {
        roots.set(command.name, { type: 1, name: command.name, name_localizations: command.nameTranslations, ...leaf, ...settings });
        continue;
      }
      const [rootName, ...rest] = path as [string, ...string[]];
      let root = roots.get(rootName);
      if (!root) roots.set(rootName, (root = { type: 1, name: rootName, description: `/${rootName}`, options: [], ...settings }));
      translate(root, command, 0);
      let siblings = root.options!;
      const name = rest.pop()!;
      if (rest[0]) {
        let group = siblings.find((o) => o.name === rest[0]);
        if (!group) siblings.push((group = { type: 2, name: rest[0], description: `/${rootName} ${rest[0]}`, options: [] }));
        translate(group, command, 1);
        siblings = group.options!;
      }
      const own: OptionBody = { type: 1, name, ...leaf };
      translate(own, command, path.length - 1);
      siblings.push(own);
    }
    return [...roots.values()];
  }
}

/** Adds the translations of one part of a subcommand's name. Several commands share the first parts. */
function translate(body: OptionBody | CommandBody, command: StoredCommand, part: number): void {
  for (const [locale, name] of Object.entries(command.nameTranslations ?? {})) {
    const translation = name.split(" ")[part]!;
    const names = (body.name_localizations ??= {}) as Record<string, string>;
    if ((names[locale] ??= translation) !== translation) {
      throw new AypaError(`"${body.name}" is translated to both "${names[locale]}" and "${translation}" for ${locale}`);
    }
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

function settingsBody({ defaultMemberPermissions, guildOnly = false, nsfw = false, userInstall = false }: CommandSettings): {
  default_member_permissions: string | null;
  contexts?: number[];
  integration_types?: number[];
  nsfw: boolean;
} {
  return {
    default_member_permissions: defaultMemberPermissions === undefined ? null : String(resolvePermissions(defaultMemberPermissions)),
    contexts: guildOnly ? [0] : userInstall ? [0, 1, 2] : undefined,
    integration_types: userInstall ? [0, 1] : undefined,
    nsfw,
  };
}
