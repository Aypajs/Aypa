import type { RawActionRow, RawButton, RawSelect } from "../types/index.js";

/** Puts up to five buttons, or one select menu, on a line. */
export function row(...components: (RawButton | RawSelect)[]): RawActionRow {
  return { type: 1, components };
}
