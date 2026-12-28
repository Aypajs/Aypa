import { type AutocompleteInteraction, type Choice, choiceBody } from "../interactions/autocomplete.js";
import type { Channel } from "../structures/channel.js";
import { type ChannelType, channelTypeNumber } from "../structures/channel-type.js";
import type { Member } from "../structures/member.js";
import type { Role } from "../structures/role.js";
import type { User } from "../structures/user.js";
import type { Translations } from "./registry.js";
import type { RawAttachment, RawFileType } from "../types/index.js";

export const OPTION_TYPES = {
  string: 3,
  integer: 4,
  boolean: 5,
  user: 6,
  member: 6,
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
  /** What people see below the name of the option. */
  description: string;
  /** The name in other languages, such as `{ de: "…" }`. */
  nameTranslations?: Translations;
  /** The description in other languages, such as `{ de: "…" }`. */
  descriptionTranslations?: Translations;
  /** Default: false. */
  required?: boolean;
}

/** A command option for text. */
export interface StringOption extends OptionBase {
  /** Makes it an option for text. */
  type: "string";
  /** The only values the user can pick, up to 25. */
  choices?: readonly Choice<string>[];
  /** Suggests values while someone types. */
  autocomplete?: Autocomplete<string>;
  /** The fewest characters. */
  minLength?: number;
  /** The most characters. */
  maxLength?: number;
}

/** A command option for a number. */
export interface NumberOption extends OptionBase {
  /** "integer" only accepts whole numbers. */
  type: "integer" | "number";
  /** The only values the user can pick, up to 25. */
  choices?: readonly Choice<number>[];
  /** Suggests values while someone types. */
  autocomplete?: Autocomplete<number>;
  /** The lowest number. */
  min?: number;
  /** The highest number. */
  max?: number;
}

/** A command option for a channel. */
export interface ChannelOption extends OptionBase {
  /** Makes it an option for a channel. */
  type: "channel";
  /** Only offer these kinds of channels, e.g. `["text", "forum"]`. */
  channelTypes?: readonly ChannelType[];
}

/** A command option for a file. */
export interface AttachmentOption extends OptionBase {
  /** Makes it an option for a file. */
  type: "attachment";
  /** Which files can be picked: "image", "video", "audio", or extensions such as ".pdf". Only checks the name. */
  fileTypes?: readonly RawFileType[];
}

/** A command option without settings of its own, such as one for a member. */
export interface OtherOption extends OptionBase {
  /** "member" gives you a user's server profile, or undefined if they are not in the server. */
  type: "boolean" | "user" | "member" | "role" | "mentionable";
}

/** Any option of a slash command. */
export type CommandOption = StringOption | NumberOption | ChannelOption | AttachmentOption | OtherOption;

interface OptionTypes {
  string: string;
  integer: number;
  number: number;
  boolean: boolean;
  user: User;
  /** Discord also lets people pick users who are not in the server. */
  member: Member | undefined;
  channel: Channel;
  role: Role;
  mentionable: User | Role;
  attachment: RawAttachment;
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

export interface OptionBody {
  type: number;
  name: string;
  name_localizations?: Translations;
  description: string;
  description_localizations?: Translations;
  options?: OptionBody[];
}

export function optionsBody(options: Record<string, CommandOption> = {}): OptionBody[] {
  return requiredFirst(options).map(([name, option]) => ({
      type: OPTION_TYPES[option.type],
      name,
      name_localizations: option.nameTranslations,
      description: option.description,
      description_localizations: option.descriptionTranslations,
      required: option.required ?? false,
      ...("choices" in option && { choices: option.choices?.map(choiceBody) }),
      ...("autocomplete" in option && { autocomplete: option.autocomplete !== undefined }),
      ...(option.type === "string" && { min_length: option.minLength, max_length: option.maxLength }),
      ...((option.type === "integer" || option.type === "number") && { min_value: option.min, max_value: option.max }),
      ...(option.type === "channel" && { channel_types: option.channelTypes?.map(channelTypeNumber) }),
      ...(option.type === "attachment" && { file_types: option.fileTypes }),
    }));
}

/** The options in the order that Discord wants. */
export function requiredFirst(options: Record<string, CommandOption> = {}): [name: string, option: CommandOption][] {
  return Object.entries(options).sort(([, a], [, b]) => Number(b.required ?? false) - Number(a.required ?? false));
}
