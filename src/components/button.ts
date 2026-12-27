import { AypaError } from "../errors.js";
import type { RawButton } from "../types/index.js";
import { emojiBody } from "./emoji.js";

const BUTTON_STYLES = { primary: 1, secondary: 2, success: 3, danger: 4 } as const;

export interface ButtonOptions {
  /** Identifies the button in `client.component()`. Up to 100 characters. */
  id?: string;
  /** Opens a link instead of triggering an interaction. Use one of `id`, `url` and `productId`. */
  url?: string;
  /** Lets people buy this product. Discord chooses the look, so nothing else but `disabled` works with it. */
  productId?: string;
  /** The text on the button. */
  label?: string;
  /** A unicode emoji ("👍") or a custom one ("name:id"). */
  emoji?: string;
  /** Default: "secondary". */
  style?: keyof typeof BUTTON_STYLES;
  /** Whether it is grayed out and cannot be used. */
  disabled?: boolean;
}

/** Creates a button. Put it in a `row()`. */
export function button(options: ButtonOptions): RawButton {
  const { id, url, productId, label, emoji, style = "secondary", disabled } = options;
  if ([id, url, productId].filter((value) => value !== undefined).length !== 1) {
    throw new AypaError("A button needs either an id or a url, or a productId");
  }
  if (productId !== undefined) return { type: 2, style: 6, sku_id: productId, disabled };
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
