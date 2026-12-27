import type {
  FormCheckboxField,
  FormColorField,
  FormField,
  FormFields,
  FormFileField,
  FormRadioField,
} from "../components/form.js";
import type { RawAttachment, RawModalInteraction, RawSubmittedField } from "../types/index.js";
import { ReplyableInteraction } from "./base.js";

const FILE_UPLOAD = 19;

/** Someone submitted a form. */
export class FormInteraction extends ReplyableInteraction<RawModalInteraction> {
  /** The ID that you gave it. */
  get customId(): string {
    return this.raw.data.custom_id;
  }

  /** The text the user entered, or the option they picked in a radio field, by field name. */
  get fields(): Record<string, string> {
    const fields: Record<string, string> = {};
    for (const { custom_id: name, value } of this.#submitted()) if (typeof value === "string") fields[name] = value;
    return fields;
  }

  /** What was picked in menus and checkboxes, by field name: the option values, or IDs for user, role and channel menus. */
  get values(): Record<string, string[]> {
    const picked: Record<string, string[]> = {};
    for (const { type, custom_id: name, values } of this.#submitted()) if (values && type !== FILE_UPLOAD) picked[name] = values;
    return picked;
  }

  /** Whether each single checkbox was ticked, by field name. */
  get checked(): Record<string, boolean> {
    const checked: Record<string, boolean> = {};
    for (const { custom_id: name, value } of this.#submitted()) if (typeof value === "boolean") checked[name] = value;
    return checked;
  }

  /** The colors the user picked, as numbers such as `0x439cfb`, by field name. */
  get colors(): Record<string, number> {
    const colors: Record<string, number> = {};
    for (const { custom_id: name, value } of this.#submitted()) if (typeof value === "number") colors[name] = value;
    return colors;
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

type KeysOf<F extends FormFields, Kind> = { [K in keyof F]: F[K] extends Kind ? K : never }[keyof F];

/** Discord sends nothing for a field that was left empty. */
type Picked<Field, T> = Field extends { required: false } ? T | undefined : T;

/** A submitted form whose field names are known. */
export type SubmittedForm<F extends FormFields> = Omit<FormInteraction, "fields" | "values" | "files" | "checked" | "colors"> & {
  readonly fields: { [K in KeysOf<F, FormField>]: string } & { [K in KeysOf<F, FormRadioField>]: Picked<F[K], string> };
  readonly values: {
    [K in Exclude<keyof F, KeysOf<F, FormField | FormFileField | FormRadioField | FormCheckboxField | FormColorField>>]: string[];
  };
  readonly checked: { [K in KeysOf<F, FormCheckboxField>]: boolean };
  readonly colors: { [K in KeysOf<F, FormColorField>]: Picked<F[K], number> };
  readonly files: { [K in KeysOf<F, FormFileField>]: RawAttachment[] };
};
