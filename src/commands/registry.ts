import { AypaError, CooldownError, UserError } from "../errors.js";
import type { AutocompleteInteraction } from "../interactions/autocomplete.js";
import type { CommandInteraction } from "../interactions/command.js";
import { ownText } from "../languages.js";
import type { Message } from "../structures/message.js";
import { permissionBit, type PermissionInput, type PermissionName, Permissions, resolvePermissions } from "../structures/permissions.js";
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

/** How long people wait before they use a command again. */
export interface Cooldown {
  /** How long the wait is. */
  seconds: number;
  /** How often they can use the command in that time, which starts with the first use. Default: 1. */
  uses?: number;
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
  /** For your own help command, see `client.commands`. */
  category?: string;
  /** Only the bot's owner can use it, or everyone in its team except read-only members. Others still see it. Default: false. */
  ownerOnly?: boolean;
  /** What the bot itself has to be allowed to do in the channel. If it is not, the person sees what is missing. */
  botPermissions?: readonly PermissionName[];
  /** Run one after another before the command. It only runs if all of them return true. */
  checks?: readonly CommandCheck[];
  /** How long to wait before using the command again, in seconds. Forgotten when the bot restarts. */
  cooldown?: number | Cooldown;
}

/** A command that starts with a slash. */
export interface SlashCommand<O extends Record<string, CommandOption>> extends CommandSettings {
  /** Not needed for slash commands. */
  type?: "slash";
  /** Lowercase. Use spaces for subcommands: "tag add". */
  name: string;
  /** The description of the command. */
  description: string;
  /** The description in other languages, such as `{ de: "…" }`. */
  descriptionTranslations?: Translations;
  /**
   * Also run it when someone types it as a normal message: `!roll 6` with the client's `prefix`, and always
   * `@YourBot roll 6`. Everyone sees the answers, and forms do not work. Default: false.
   */
  typed?: boolean;
  /** Other names for people who type it, such as `["p"]` for `!p`. Only with `typed: true`. Discord has none for slash commands. */
  aliases?: readonly string[];
  /** Options by name. Discord shows required ones first. */
  options?: O & Record<string, CommandOption>;
  /** What happens when someone uses it. */
  run(interaction: CommandInteraction, options: OptionValues<O>): unknown;
}

/** A command in the right-click menu of people. */
export interface UserCommand extends CommandSettings {
  /** Shown under Apps when right-clicking a user. */
  type: "user";
  /** The name of the command. */
  name: string;
  /** What happens when someone uses it. */
  run(interaction: CommandInteraction, user: User): unknown;
}

/** A command in the right-click menu of messages. */
export interface MessageCommand extends CommandSettings {
  /** Shown under Apps when right-clicking a message. */
  type: "message";
  /** The name of the command. */
  name: string;
  /** What happens when someone uses it. */
  run(interaction: CommandInteraction, message: Message): unknown;
}

/** Any command, with the types of its options left out. */
type StoredCommand =
  | (Omit<SlashCommand<Record<string, CommandOption>>, "run"> & { run(interaction: CommandInteraction, options: never): unknown })
  | UserCommand
  | MessageCommand;

/** A command that the bot knows, for example for a help command. */
export interface CommandInfo {
  /** Whether it is a slash command (`"slash"`) or in a right-click menu. */
  type: "slash" | "user" | "message";
  /** The name of the command. */
  name: string;
  /** Null for user and message commands. */
  description: string | null;
  /** What you gave as `category`. */
  category: string | null;
  /** Whether only the bot's owners can use it. */
  ownerOnly: boolean;
  /** Whether people can also type it as a normal message. */
  typed: boolean;
  /** Its other names for people who type it. */
  aliases: readonly string[];
}

/** What subcommands with the same first word have in common: `"tag"` for `"tag add"` and `"tag remove"`. */
export interface CommandGroup {
  /** The first word of the commands, or the first two. */
  name: string;
  /** What Discord shows for all of them together, up to 100 characters. */
  description: string;
  /** The description in other languages, such as `{ de: "…" }`. */
  descriptionTranslations?: Translations;
}

const TYPE_NUMBERS = { slash: 1, user: 2, message: 3 } as const;

interface CommandBody extends Partial<OptionBody> {
  type: number;
  name: string;
  default_member_permissions?: string | null;
  contexts?: number[];
}

/** The commands a client knows about. */
export class Commands {
  /** By type and name. */
  readonly registered = new Map<string, StoredCommand>();
  /** By name. */
  readonly groups = new Map<string, CommandGroup>();
  /** For all commands. */
  readonly #checks: readonly CommandCheck[];
  /** When each cooldown ends, by type and name of the command and then by who has to wait. The first ones end first. */
  readonly #cooldowns = new Map<string, Map<string, { end: number; uses: number }>>();

  constructor(checks: readonly CommandCheck[] = []) {
    this.#checks = checks;
  }

  list(): CommandInfo[] {
    return [...this.registered.values()].map((command) => ({
      type: command.type ?? "slash",
      name: command.name,
      description: "description" in command ? command.description : null,
      category: command.category ?? null,
      ownerOnly: command.ownerOnly ?? false,
      typed: "typed" in command && command.typed === true,
      aliases: ("aliases" in command && command.aliases) || [],
    }));
  }

  neededPermissions(): PermissionName[] {
    return [...new Set([...this.registered.values()].flatMap(({ botPermissions = [] }) => botPermissions))];
  }

  /** The commands that people can type. */
  typed(): SlashCommand<{}>[] {
    return [...this.registered.values()].filter((command) => "typed" in command && command.typed === true) as SlashCommand<{}>[];
  }

  find(interaction: CommandInteraction): StoredCommand | undefined {
    return this.registered.get(keyOf(interaction));
  }

  add(command: StoredCommand): void {
    const type = command.type ?? "slash";
    const key = `${type}:${command.name}`;
    if (this.registered.has(key)) throw new AypaError(`The command "${command.name}" is already registered`);
    const { cooldown } = command;
    const seconds = typeof cooldown === "object" ? cooldown.seconds : cooldown;
    if (seconds !== undefined && !(seconds > 0)) throw new AypaError(`The cooldown of "${command.name}" has to be above 0, got ${seconds}`);
    const uses = typeof cooldown === "object" ? cooldown.uses : undefined;
    if (uses !== undefined && !(Number.isInteger(uses) && uses > 0)) {
      throw new AypaError(`The uses of "${command.name}" have to be a whole number above 0, got ${uses}`);
    }
    // Finds typing mistakes at the start instead of when someone uses the command.
    for (const name of command.botPermissions ?? []) permissionBit(name);
    if (type === "slash") {
      const [root, ...path] = command.name.split(" ");
      if (path.length > 2) throw new AypaError(`"${command.name}" has too many parts. Discord allows up to three`);
      for (const name of Object.values(command.nameTranslations ?? {})) {
        if (name.split(" ").length !== path.length + 1) {
          throw new AypaError(`"${name}" must have as many parts as "${command.name}", which it translates`);
        }
      }
      for (const other of this.registered.values()) {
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
    if ("aliases" in command && command.aliases?.length && !command.typed) throw new AypaError(`"${command.name}" needs "typed: true" for its aliases`);
    const own = "typed" in command && command.typed ? namesOf(command) : { names: [], aliases: [] };
    for (const [i, alias] of own.aliases.entries()) {
      if (!/^\S+( \S+){0,2}$/.test(alias) || alias !== alias.toLowerCase()) throw new AypaError(`The alias "${alias}" has to be one to three lowercase words`);
      if (own.names.includes(alias) || own.aliases.indexOf(alias) !== i) throw new AypaError(`"${command.name}" has the name "${alias}" twice`);
    }
    for (const other of this.typed()) {
      const { names, aliases } = namesOf(other);
      const taken = own.aliases.find((alias) => names.includes(alias) || aliases.includes(alias)) ?? own.names.find((name) => aliases.includes(name));
      if (taken) throw new AypaError(`"${command.name}" and "${other.name}" cannot both be typed as "${taken}"`);
    }
    this.registered.set(key, command);
  }

  addGroup(group: CommandGroup): void {
    const { name, description } = group;
    if (!/^\S+( \S+)?$/.test(name)) throw new AypaError(`"${name}" has to be the first word of some commands, or the first two`);
    if (!description || description.length > 100) throw new AypaError(`The description of "${name}" has to be 1 to 100 characters long`);
    if (this.groups.has(name)) throw new AypaError(`The command group "${name}" is already registered`);
    this.groups.set(name, group);
  }

  /** What Discord shows for a group. It needs a text also if there is none. */
  #describe(name: string): Pick<OptionBody, "description" | "description_localizations"> {
    const { description = `/${name}`, descriptionTranslations } = this.groups.get(name) ?? {};
    return { description, description_localizations: descriptionTranslations };
  }

  /** Runs the handler for an interaction, if there is one. */
  async run(interaction: CommandInteraction): Promise<void> {
    const name = keyOf(interaction);
    const command = this.registered.get(name);
    if (!command) return;
    const input = command.type === "user" || command.type === "message" ? interaction.target : slashInput(command.options, interaction);
    if (command.ownerOnly && !(await interaction.client.isOwner(interaction.user.id))) {
      throw new UserError(ownText(interaction.client.texts, interaction, "aypa.ownerOnly"));
    }
    if (command.botPermissions) checkBot(command.botPermissions, interaction);
    for (const check of [...this.#checks, ...(command.checks ?? [])]) {
      const result = await check(interaction);
      if (result !== true) throw new UserError(result || ownText(interaction.client.texts, interaction, "aypa.denied"));
    }
    const wait = command.cooldown ? this.#cool(name, command.cooldown, interaction) : 0;
    if (wait) throw new CooldownError(wait, (time) => ownText(interaction.client.texts, interaction, "aypa.cooldown", { time }));
    await command.run(interaction, input as never);
  }

  /** Starts a cooldown. Returns how many milliseconds are left if there already is one. */
  #cool(name: string, cooldown: number | Cooldown, { user, channelId, guildId }: CommandInteraction): number {
    const { seconds, uses = 1, per = "user" } = typeof cooldown === "number" ? { seconds: cooldown } : cooldown;
    const key = { user: user.id, channel: channelId, guild: guildId }[per] ?? user.id;
    let ends = this.#cooldowns.get(name);
    if (!ends) this.#cooldowns.set(name, (ends = new Map()));
    const now = performance.now();
    for (const [other, { end }] of ends) {
      if (end > now) break;
      ends.delete(other);
    }
    const current = ends.get(key);
    // After a reload with a shorter cooldown, the first ones no longer end first.
    if (!current || current.end <= now) {
      ends.delete(key);
      ends.set(key, { end: now + seconds * 1000, uses: 1 });
    } else if (current.uses < uses) current.uses++;
    else return current.end - now;
    return 0;
  }

  async autocomplete(interaction: AutocompleteInteraction): Promise<void> {
    const command = this.registered.get(`slash:${interaction.commandName}`);
    const { name, value } = interaction.focused;
    const option = command && "options" in command ? command.options?.[name] : undefined;
    if (option && "autocomplete" in option && option.autocomplete) {
      await interaction.suggest(await option.autocomplete(value, interaction));
    }
  }

  /** The command list in the format Discord expects, with subcommands grouped together. */
  body(global = true): CommandBody[] {
    for (const name of this.groups.keys()) {
      const used = [...this.registered.values()].some((command) => (command.type ?? "slash") === "slash" && command.name.startsWith(`${name} `));
      if (!used) throw new AypaError(`There is no command that starts with "${name} ", so the group "${name}" has nothing to describe`);
    }
    const roots = new Map<string, CommandBody>();
    for (const command of this.registered.values()) {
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
      if (!root) roots.set(rootName, (root = { type: 1, name: rootName, ...this.#describe(rootName), options: [], ...settings }));
      translate(root, command, 0);
      let siblings = root.options!;
      const name = rest.pop()!;
      if (rest[0]) {
        let group = siblings.find((o) => o.name === rest[0]);
        if (!group) siblings.push((group = { type: 2, name: rest[0], ...this.#describe(`${rootName} ${rest[0]}`), options: [] }));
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

/** What people can type for a command. */
function namesOf({ name, nameTranslations = {}, aliases = [] }: Pick<SlashCommand<{}>, "name" | "nameTranslations" | "aliases">): { names: string[]; aliases: readonly string[] } {
  return { names: [name, ...Object.values(nameTranslations)], aliases };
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

/** Direct messages have no permissions, so nothing can be missing there. */
function checkBot(needed: readonly PermissionName[], interaction: CommandInteraction): void {
  const { guildId, raw } = interaction;
  const allowed = BigInt(raw.app_permissions);
  if (!guildId || allowed & Permissions.Administrator) return;
  const missing = needed.filter((name) => !(allowed & permissionBit(name)));
  if (missing.length) throw new UserError(ownText(interaction.client.texts, interaction, "aypa.permissions", { permissions: permissionNames(missing) }));
}

/** Permissions as a text. "BanMembers" is "Ban Members" in Discord's settings. */
export function permissionNames(names: readonly string[]): string {
  return names.map((name) => name.replace(/([a-z])([A-Z])/g, "$1 $2")).join(", ");
}

/** The key of a command in the list: its type and name. */
function keyOf({ raw, commandName }: CommandInteraction): string {
  return `${(["slash", "user", "message"] as const)[raw.data.type - 1]}:${commandName}`;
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
    contexts: guildOnly ? [0] : userInstall ? [0, 1, 2] : [0, 1],
    integration_types: userInstall ? [0, 1] : [0],
    nsfw,
  };
}
