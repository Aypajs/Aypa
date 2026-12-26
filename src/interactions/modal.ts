import type { ModalField, ModalFields, ModalFileField } from "../components/modal.js";
import type { RawAttachment, RawModalInteraction, RawSubmittedField } from "../types/index.js";
import { ReplyableInteraction } from "./base.js";

const FILE_UPLOAD = 19;

/** Someone submitted a form. */
export class ModalInteraction extends ReplyableInteraction<RawModalInteraction> {
  get customId(): string {
    return this.raw.data.custom_id;
  }

  /** The text the user entered, by field name. */
  get fields(): Record<string, string> {
    const fields: Record<string, string> = {};
    for (const { custom_id: name, value } of this.#submitted()) if (typeof value === "string") fields[name] = value;
    return fields;
  }

  /** What was picked in menus, by field name: the option values, or IDs for user, role and channel menus. */
  get values(): Record<string, string[]> {
    const picked: Record<string, string[]> = {};
    for (const { type, custom_id: name, values } of this.#submitted()) if (values && type !== FILE_UPLOAD) picked[name] = values;
    return picked;
  }

  /** The uploaded files, by field name. Their links stop working after a while, so download what you want to keep. */
  get files(): Record<string, RawAttachment[]> {
    const files: Record<string, RawAttachment[]> = {};
    const attachments = this.raw.data.resolved?.attachments ?? {};
    for (const { type, custom_id: name, values = [] } of this.#submitted()) {
      if (type === FILE_UPLOAD) files[name] = values.map((id) => attachments[id]).filter((file) => file !== undefined);
    }
    return files;
  }

  #submitted(): RawSubmittedField[] {
    return this.raw.data.components.flatMap((item) => (item.component ? [item.component] : (item.components ?? [])));
  }
}

type KeysOf<F extends ModalFields, Kind> = { [K in keyof F]: F[K] extends Kind ? K : never }[keyof F];

/** A submitted form whose field names are known. */
export type SubmittedForm<F extends ModalFields> = Omit<ModalInteraction, "fields" | "values" | "files"> & {
  readonly fields: { [K in KeysOf<F, ModalField>]: string };
  readonly values: { [K in Exclude<keyof F, KeysOf<F, ModalField | ModalFileField>>]: string[] };
  readonly files: { [K in KeysOf<F, ModalFileField>]: RawAttachment[] };
};
