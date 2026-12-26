import type { RawModalInteraction } from "../types/index.js";
import { ReplyableInteraction } from "./base.js";

/** Someone submitted a form. */
export class ModalInteraction extends ReplyableInteraction<RawModalInteraction> {
  get customId(): string {
    return this.raw.data.custom_id;
  }

  /** The text the user entered, by field name. */
  get fields(): Record<string, string> {
    const fields: Record<string, string> = {};
    for (const item of this.raw.data.components) {
      for (const input of item.component ? [item.component] : (item.components ?? [])) {
        if (typeof input.value === "string") fields[input.custom_id] = input.value;
      }
    }
    return fields;
  }
}
