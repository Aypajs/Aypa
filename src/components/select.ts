import { AypaError } from "../errors.js";
import type { RawSelect } from "../types/index.js";
import { emojiBody } from "./emoji.js";

const SELECT_TYPES = { string: 3, user: 5, role: 6, mentionable: 7, channel: 8 } as const;

/** Something to pick in a menu. */
export interface SelectOption {
  /** The text on the option. */
  label: string;
  /** What your bot gets when it is picked. */
  value: string;
  /** A smaller text below the label. */
  description?: string;
  /** A unicode emoji ("👍") or a custom one ("name:id"). */
  emoji?: string;
  /** Selected from the start. */
  default?: boolean;
}

export interface SelectOptions {
  /** Identifies the menu in `client.component()`. Up to 100 characters. */
  id: string;
  /** Your own options, up to 25. Leave out when `type` is set. */
  options?: readonly (string | SelectOption)[];
  /** Lets the user pick from the server's users, roles or channels instead. */
  type?: Exclude<keyof typeof SELECT_TYPES, "string">;
  /** The gray text that shows while nothing is filled in. */
  placeholder?: string;
  /** Fewest options that can be picked. Default: 1. */
  min?: number;
  /** Most options that can be picked. Default: 1. */
  max?: number;
  /** Whether it is grayed out and cannot be used. */
  disabled?: boolean;
}

/** Creates a select menu. Put it in a `row()` of its own. */
export function select(options: SelectOptions): RawSelect {
  const { id, type, placeholder, min, max, disabled } = options;
  if ((options.options === undefined) === (type === undefined)) throw new AypaError("A select menu needs either options or a type");
  return {
    type: SELECT_TYPES[type ?? "string"],
    custom_id: id,
    options: options.options?.map((option) =>
      typeof option === "string" ? { label: option, value: option } : { ...option, emoji: emojiBody(option.emoji) },
    ),
    placeholder,
    min_values: min,
    max_values: max,
    disabled,
  };
}
