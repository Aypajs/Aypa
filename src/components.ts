import type {
  APIActionRowComponent,
  APIButtonComponent,
  APIComponentInMessageActionRow,
  APIMessageComponentEmoji,
  APIModalInteractionResponseCallbackData,
  APISelectMenuComponent,
} from "discord-api-types/v10";
import { AypaError } from "./errors.js";

const BUTTON_STYLES = { primary: 1, secondary: 2, success: 3, danger: 4 } as const;
const SELECT_TYPES = { string: 3, user: 5, role: 6, mentionable: 7, channel: 8 } as const;

export interface ButtonOptions {
  /** Identifies the button in `client.component()`. Up to 100 characters. */
  id?: string;
  /** Opens a link instead of triggering an interaction. Use either `id` or `url`. */
  url?: string;
  label?: string;
  /** A unicode emoji ("👍") or a custom one ("name:id"). */
  emoji?: string;
  /** Default: "secondary". */
  style?: keyof typeof BUTTON_STYLES;
  disabled?: boolean;
}

export interface SelectOption {
  label: string;
  value: string;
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
  placeholder?: string;
  /** Fewest options that can be picked. Default: 1. */
  min?: number;
  /** Most options that can be picked. Default: 1. */
  max?: number;
  disabled?: boolean;
}

export interface ModalField {
  label: string;
  description?: string;
  /** "short" is one line, "paragraph" is a large box. Default: "short". */
  style?: "short" | "paragraph";
  /** Default: true. */
  required?: boolean;
  placeholder?: string;
  /** Text that is already filled in. */
  value?: string;
  minLength?: number;
  maxLength?: number;
}

export interface ModalOptions {
  /** Identifies the form in `client.modal()`. Up to 100 characters. */
  id: string;
  title: string;
  /** One to five text fields, by name. */
  fields: Record<string, ModalField>;
}

/** Puts up to five buttons, or one select menu, on a line. */
export function row(...components: APIComponentInMessageActionRow[]): APIActionRowComponent<APIComponentInMessageActionRow> {
  return { type: 1, components };
}

export function button(options: ButtonOptions): APIButtonComponent {
  const { id, url, label, emoji, style = "secondary", disabled } = options;
  if ((id === undefined) === (url === undefined)) throw new AypaError("A button needs either an id or a url");
  return {
    type: 2,
    style: url === undefined ? BUTTON_STYLES[style] : 5,
    custom_id: id,
    url,
    label,
    emoji: emojiBody(emoji),
    disabled,
  } as APIButtonComponent;
}

export function select(options: SelectOptions): APISelectMenuComponent {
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
  } as APISelectMenuComponent;
}

function emojiBody(emoji: string | undefined): APIMessageComponentEmoji | undefined {
  if (!emoji) return undefined;
  const [, animated, name, id] = /^<?(a:)?:?(\w+):(\d+)>?$/.exec(emoji) ?? [];
  return id ? { id, name, animated: animated !== undefined } : { name: emoji };
}

/** @internal */
export function modalBody({ id, title, fields }: ModalOptions): APIModalInteractionResponseCallbackData {
  return {
    custom_id: id,
    title,
    components: Object.entries(fields).map(([name, field]) => ({
      type: 18,
      label: field.label,
      description: field.description,
      component: {
        type: 4,
        custom_id: name,
        style: field.style === "paragraph" ? 2 : 1,
        required: field.required,
        placeholder: field.placeholder,
        value: field.value,
        min_length: field.minLength,
        max_length: field.maxLength,
      },
    })),
  };
}
