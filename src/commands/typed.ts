import { AypaError, DiscordAPIError, UserError } from "../errors.js";
import type { TypedInteraction } from "../interactions/typed.js";
import { ownText, type OwnTextName } from "../languages.js";
import type { Channel } from "../structures/channel.js";
import { channelTypeNumber } from "../structures/channel-type.js";
import { Member } from "../structures/member.js";
import type { Message } from "../structures/message.js";
import { type PermissionInput, Permissions, resolvePermissions } from "../structures/permissions.js";
import type { RawAttachment, RawCommandInteraction, RawCommandOption, RawFileType, RawMember, RawResolved } from "../types/index.js";
import { type CommandOption, OPTION_TYPES, requiredFirst } from "./options.js";
import { type Locale, permissionNames, type SlashCommand } from "./registry.js";

/** The words that count as true and false. */
const YES = ["yes", "true", "on", "1", "y"];
const NO = ["no", "false", "off", "0", "n"];
/** Longer lists of choices would hide the rest of the explanation. */
const MAX_CHOICES = 80;
const PRIVATE_THREAD = 12;
const EXTENSIONS: Record<string, RegExp> = {
  image: /\.(png|jpe?g|gif|webp|avif|bmp|heic)$/i,
  video: /\.(mp4|mov|webm|mkv|avi)$/i,
  audio: /\.(mp3|ogg|wav|flac|m4a|aac|opus)$/i,
};

/** What every typed command has in common, with the types of its options left out. */
export type TypedCommand = Pick<
  SlashCommand<Record<string, CommandOption>>,
  "name" | "nameTranslations" | "aliases" | "options" | "guildOnly" | "nsfw" | "defaultMemberPermissions"
>;

/** A command that was found in a message. */
export interface TypedMatch {
  command: TypedCommand;
  /** What the person typed after the name, exactly as it was. */
  rest: string;
}

/** Finds the command that a text starts with. The longest name counts: "tag add" goes before "tag". */
export function findTyped(text: string, commands: readonly TypedCommand[]): TypedMatch | undefined {
  for (const words of [3, 2, 1]) {
    const typed = new RegExp(`^\\S+(?:\\s+\\S+){${words - 1}}`).exec(text)?.[0];
    if (typed === undefined) continue;
    const name = typed.toLowerCase().split(/\s+/).join(" ");
    const command = commands.find((command) => command.name === name || Object.values(command.nameTranslations ?? {}).includes(name) || command.aliases?.includes(name));
    if (command) return { command, rest: text.slice(typed.length).trim() };
  }
  return undefined;
}

/** The interaction that Discord would have sent for a slash command, without the options. */
export function typedInteraction(message: Message, name: string, botId: string, locale: string): RawCommandInteraction {
  const { id, channelId, guildId, raw } = message;
  const [root = "", ...path] = name.split(" ");
  const nested = path.reduceRight<RawCommandOption[]>((options, part, i) => [{ name: part, type: path.length - i, options }], []);
  return {
    type: 2,
    id,
    application_id: botId,
    token: "",
    channel: { id: channelId, type: message.channel?.raw.type ?? (guildId ? 0 : 1), name: message.channel?.name ?? null },
    channel_id: channelId,
    locale,
    // Filled in once something asks for it.
    app_permissions: "0",
    entitlements: [],
    context: guildId ? 0 : 1,
    authorizing_integration_owners: {},
    data: { id: "0", name: root, type: 1, options: nested, resolved: {} },
    ...(guildId ? { guild_id: guildId, guild_locale: locale } : { user: raw.author }),
  };
}

/**
 * Checks what Discord checks itself for slash commands: who may use the command, and where. Fails if that
 * cannot be found out. Also works out the permissions in this channel, and returns it if it is in a server.
 */
export async function checkAccess(command: TypedCommand & { botPermissions?: readonly unknown[] }, interaction: TypedInteraction): Promise<Channel | undefined> {
  const { client, message, raw } = interaction;
  const { member, guildId } = message;
  if (!guildId) {
    if (command.guildOnly) refuse(interaction, "aypa.guildOnly");
    // Nobody can tell how old someone is here.
    if (command.nsfw) refuse(interaction, "aypa.nsfw");
    return undefined;
  }
  const guild = client.guilds.get(guildId);
  if (!guild || !member) throw new AypaError(`The server ${guildId} is not cached, so Aypa cannot check who may use "${command.name}"`);
  const channel = message.channel ?? (await client.fetchChannel(message.channelId));
  const permissions = member.permissionsIn(channel);
  raw.member = { ...member.raw, permissions: String(permissions) } as NonNullable<typeof raw.member>;

  if (command.nsfw) {
    const source = channel.isThread ? (client.channels.get(channel.parentId ?? "") ?? (await client.fetchChannel(channel.parentId!))) : channel;
    if (!source.nsfw) refuse(interaction, "aypa.nsfw");
  }
  if (command.defaultMemberPermissions !== undefined) checkMember(command.defaultMemberPermissions, permissions, interaction);
  if (command.botPermissions?.length) {
    const me = guild.members.get(client.user.id) ?? (await guild.fetchMember(client.user.id));
    raw.app_permissions = String(me.permissionsIn(channel));
  }
  return channel;
}

/** As on Discord, an empty list leaves only administrators. */
function checkMember(input: PermissionInput, permissions: bigint, interaction: TypedInteraction): void {
  if (permissions & Permissions.Administrator) return;
  const needed = resolvePermissions(input) || Permissions.Administrator;
  const missing = Object.entries(Permissions).filter(([, bit]) => needed & ~permissions & bit);
  if (missing.length) refuse(interaction, "aypa.memberPermissions", { permissions: permissionNames(missing.map(([name]) => name)) });
}

/** Reads the options from the text after the command, and puts them where Discord would. */
export async function readOptions({ command, rest }: TypedMatch, interaction: TypedInteraction, prefix: string, channel: Channel | undefined): Promise<void> {
  const { data } = interaction.raw;
  const resolved: RawResolved = (data.resolved = {});
  const files = [...interaction.message.attachments];
  const options = requiredFirst(command.options);
  const texts = options.filter(([, { type }]) => type !== "attachment");
  const found: RawCommandOption[] = [];

  const wrong = (name?: string, option?: CommandOption): never => {
    const usage = [prefix + shown(command.name, command.nameTranslations, interaction), ...options.map((entry) => describe(entry, interaction))].join(" ");
    const explained = ownText(interaction.client.texts, interaction, "aypa.usage", { usage: `\`${usage.replaceAll("`", "'")}\`` });
    if (!name || !option) throw new UserError(explained);
    const label = shown(name, option.nameTranslations, interaction);
    const description = shown(option.description, option.descriptionTranslations, interaction);
    throw new UserError(`${ownText(interaction.client.texts, interaction, "aypa.option", { option: `**${label}**`, description })}\n${explained}`);
  };

  for (const [name, option] of options) {
    let value: RawCommandOption["value"] | undefined;
    if (option.type === "attachment") {
      const file = files.shift();
      if (file && !fits(file, option.fileTypes)) wrong(name, option);
      if (file) (resolved.attachments ??= {})[file.id] = file;
      value = file?.id;
    } else {
      const isLast = texts.at(-1)?.[0] === name;
      const [text, after] = option.type === "string" && isLast ? [unquote(rest), ""] : nextWord(rest);
      if (text !== undefined) {
        value = await readValue(option, text, interaction, resolved);
        if (value === undefined) wrong(name, option);
      }
      rest = after;
    }
    if (value !== undefined) found.push({ name, type: OPTION_TYPES[option.type], value });
    else if (option.required) wrong(name, option);
  }
  for (const [id, member] of Object.entries(resolved.members ?? {})) {
    const profile = new Member(interaction.client, channel!.guildId!, { ...member, user: resolved.users![id]! } as RawMember);
    member.permissions = String(profile.permissionsIn(channel!));
  }
  // Doing something with only a part of what someone wrote would surprise them.
  if (rest) wrong();

  let level = data.options!;
  while (level[0]) level = level[0].options!;
  level.push(...found);
}

/** Undefined if there is nothing left. */
function nextWord(text: string): [word: string | undefined, rest: string] {
  if (!text) return [undefined, ""];
  const [all, quoted, word] = /^(?:["“”]([^"“”]*)["“”](?=\s|$)|(\S+))\s*/.exec(text)!;
  return [quoted ?? word!, text.slice(all.length)];
}

/** The last text of a command needs no quotes, but some people use them anyway. */
function unquote(text: string): string | undefined {
  return text ? (/^["“”]([^"“”]*)["“”]$/.exec(text)?.[1] ?? text) : undefined;
}

/** Turns a text into the value of an option, or undefined if it does not fit. */
async function readValue(
  option: Exclude<CommandOption, { type: "attachment" }>,
  text: string,
  interaction: TypedInteraction,
  resolved: RawResolved,
): Promise<string | number | boolean | undefined> {
  const same = (other: string | number) => String(other).toLowerCase() === text.toLowerCase();
  switch (option.type) {
    case "string":
    case "integer":
    case "number": {
      if (option.choices) {
        for (const choice of option.choices) {
          if (typeof choice !== "object") {
            if (same(choice)) return choice;
          } else if (same(choice.value) || same(choice.name) || Object.values(choice.nameTranslations ?? {}).some(same)) return choice.value;
        }
        return undefined;
      }
      if (option.type === "string") return text.length >= (option.minLength ?? 0) && text.length <= (option.maxLength ?? 6000) ? text : undefined;
      const number = /^[-+]?\d+(?:[.,]\d+)?$/.test(text) ? Number(text.replace(",", ".")) : NaN;
      if (!Number.isFinite(number) || Math.abs(number) > Number.MAX_SAFE_INTEGER || (option.type === "integer" && !Number.isInteger(number))) return undefined;
      return number >= (option.min ?? -Infinity) && number <= (option.max ?? Infinity) ? number : undefined;
    }
    case "boolean": {
      const own = (name: OwnTextName) => ownText(interaction.client.texts, interaction, name);
      if (same(own("aypa.yes")) || YES.some(same)) return true;
      return same(own("aypa.no")) || NO.some(same) ? false : undefined;
    }
    case "user":
    case "member":
      return readUser(text, interaction, resolved);
    case "role":
      return readRole(text, interaction, resolved);
    case "mentionable":
      return readRole(text, interaction, resolved) ?? (await readUser(text, interaction, resolved));
    case "channel": {
      const channel = readChannel(text, interaction);
      if (!channel || (option.channelTypes && !option.channelTypes.some((type) => channelTypeNumber(type) === channel.raw.type))) return undefined;
      const { id, type, name, parent_id, thread_metadata } = channel.raw;
      const permissions = String(interaction.message.member!.permissionsIn(channel));
      (resolved.channels ??= {})[id] = { id, type, name: name ?? null, parent_id: parent_id ?? null, thread_metadata: thread_metadata ?? null, permissions };
      return id;
    }
  }
}

/** Takes a mention or an ID, because names are not unique. */
function readId(text: string, mention: RegExp): string | undefined {
  return mention.exec(text)?.[1] ?? /^\d{17,20}$/.exec(text)?.[0];
}

async function readUser(text: string, { client, message }: TypedInteraction, resolved: RawResolved): Promise<string | undefined> {
  const id = readId(text, /^<@!?(\d+)>$/);
  if (!id) return undefined;
  const { guildId } = message;
  const { member, ...mentioned } = message.raw.mentions.find((user) => user.id === id) ?? {};
  let user = "id" in mentioned ? mentioned : undefined;
  let raw = member;
  try {
    if (guildId && !raw) ({ user, ...raw } = (await client.guilds.get(guildId)!.fetchMember(id)).raw);
  } catch (error) {
    // They are not in the server.
    if (!(error instanceof DiscordAPIError && error.status === 404)) throw error;
  }
  try {
    user ??= (await client.fetchUser(id)).raw;
  } catch (error) {
    if (error instanceof DiscordAPIError && error.status === 404) return undefined;
    throw error;
  }
  (resolved.users ??= {})[id] = user;
  if (raw) (resolved.members ??= {})[id] = { ...raw, permissions: "0" };
  return id;
}

function readRole(text: string, { guild }: TypedInteraction, resolved: RawResolved): string | undefined {
  const role = guild?.roles.get(readId(text, /^<@&(\d+)>$/) ?? "");
  if (!role) return undefined;
  (resolved.roles ??= {})[role.id] = role.raw;
  return role.id;
}

/** Only finds channels that the person can see, as Discord does. */
function readChannel(text: string, { guild, message }: TypedInteraction): Channel | undefined {
  const channel = guild?.channels.get(readId(text, /^<#(\d+)>$/) ?? "");
  if (!channel || channel.hidden || !message.member?.can("ViewChannel", channel)) return undefined;
  const isPrivate = channel.raw.type === PRIVATE_THREAD && channel.id !== message.channelId;
  return isPrivate && !message.member.can("ManageThreads", channel) ? undefined : channel;
}

function fits({ filename, content_type: kind }: RawAttachment, types: readonly RawFileType[] | undefined): boolean {
  if (!types) return true;
  return types.some((type) => (type.startsWith(".") ? filename.toLowerCase().endsWith(type.toLowerCase()) : kind?.startsWith(`${type}/`) || EXTENSIONS[type]?.test(filename)));
}

/** One option in the explanation of a command: `<sides: 2-100>`, or with square brackets if it can be left out. */
function describe([name, option]: [string, CommandOption], interaction: TypedInteraction): string {
  let hint = "";
  if ("choices" in option && option.choices) {
    const names = option.choices.map((choice) => (typeof choice === "object" ? shown(choice.name, choice.nameTranslations, interaction) : choice)).join("|");
    if (names.length <= MAX_CHOICES) hint = `: ${names}`;
  } else if (option.type === "integer" || option.type === "number") {
    const { min, max } = option;
    if (min !== undefined && max !== undefined) hint = `: ${min}-${max}`;
    else if (min !== undefined) hint = `: ${min}+`;
  }
  const text = shown(name, option.nameTranslations, interaction) + hint;
  return option.required ? `<${text}>` : `[${text}]`;
}

function shown(text: string, translations: { readonly [L in Locale]?: string } | undefined, { locale }: TypedInteraction): string {
  return translations?.[locale as Locale] ?? text;
}

function refuse(interaction: TypedInteraction, name: OwnTextName, values?: Record<string, unknown>): never {
  throw new UserError(ownText(interaction.client.texts, interaction, name, values));
}
