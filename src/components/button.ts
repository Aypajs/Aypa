import { AypaError } from "../errors.js";
import type { RawButton } from "../types/index.js";
import { emojiBody } from "./emoji.js";

const BUTTON_STYLES = { primary: 1, secondary: 2, success: 3, danger: 4 } as const;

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

export function button(options: ButtonOptions): RawButton {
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
  };
}
