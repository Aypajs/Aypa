import type { RawActionRow, RawButton, RawOverflowMenu, RawSelect } from "../types/index.js";

/** Puts up to five buttons and overflow menus, or one select menu, on a line. */
export function row(...components: (RawButton | RawSelect | RawOverflowMenu)[]): RawActionRow {
  return { type: 1, components };
}
