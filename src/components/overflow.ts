import { AypaError } from "../errors.js";
import type { RawMenuItem, RawOverflowMenu } from "../types/index.js";
import { emojiBody } from "./emoji.js";

/** An action in an overflow menu. */
export interface OverflowItem {
  /** Identifies the action in `client.component()`. Up to 100 characters. */
  id?: string;
  /** Opens a link instead of triggering an interaction. Use either `id` or `url`. */
  url?: string;
  /** The text on the action. */
  label: string;
  /** Shown below the label. */
  description?: string;
  /** A unicode emoji ("👍") or a custom one ("name:id"). */
  emoji?: string;
  /** "danger" is for actions that cannot be undone. Default: "default". */
  style?: "default" | "danger";
  /** Whether it is grayed out and cannot be used. */
  disabled?: boolean;
}

/** A group of actions, with a line around it. */
export interface OverflowGroup {
  /** Shown above the group. */
  label?: string;
  /** The actions in this group. */
  items: readonly OverflowItem[];
}

/**
 * A button that opens a list of up to 8 actions. Goes in a `row()`, or on the right of a `section()`.
 * Only works in a message with a `layout`.
 */
export function overflow(...entries: (OverflowItem | OverflowGroup)[]): RawOverflowMenu {
  const groups: RawOverflowMenu["groups"] = [];
  // Actions that are not in a group and follow each other are shown together.
  let loose: RawMenuItem[] | undefined;
  for (const entry of entries) {
    if ("items" in entry) {
      groups.push({ label: entry.label, components: entry.items.map(menuItem) });
      loose = undefined;
    } else if (loose) {
      loose.push(menuItem(entry));
    } else {
      groups.push({ components: (loose = [menuItem(entry)]) });
    }
  }
  return { type: 25, groups };
}

function menuItem({ id, url, label, description, emoji, style, disabled }: OverflowItem): RawMenuItem {
  if ((id === undefined) === (url === undefined)) throw new AypaError(`The action "${label}" needs either an id or a url`);
  return {
    type: 26,
    style: url === undefined ? (style === "danger" ? 2 : 1) : 3,
    custom_id: id,
    url,
    label,
    description,
    emoji: emojiBody(emoji),
    disabled,
  };
}
