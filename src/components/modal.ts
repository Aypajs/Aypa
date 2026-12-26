import { AypaError } from "../errors.js";
import type { RawFileUpload, RawModal, RawSelect, RawTextInput } from "../types/index.js";
import { select, type SelectOptions } from "./select.js";

interface FieldBase {
  label: string;
  description?: string;
  /** Default: true. */
  required?: boolean;
}

/** A field the user types in. */
export interface ModalField extends FieldBase {
  type?: "text";
  /** "short" is one line, "paragraph" is a large box. Default: "short". */
  style?: "short" | "paragraph";
  placeholder?: string;
  /** Text that is already filled in. */
  value?: string;
  minLength?: number;
  maxLength?: number;
}

/** A menu with your own options, or with the server's users, roles or channels. */
export interface ModalMenuField extends FieldBase, Pick<SelectOptions, "options" | "placeholder" | "min" | "max"> {
  type: "select" | NonNullable<SelectOptions["type"]>;
}

/** Lets the user upload files. */
export interface ModalFileField extends FieldBase {
  type: "file";
  /** Fewest files. Default: 1, or 0 if the field is not required. */
  min?: number;
  /** Most files, up to 10. Default: 1. */
  max?: number;
}

export type ModalFields = Record<string, ModalField | ModalMenuField | ModalFileField>;

export interface ModalOptions<F extends ModalFields = ModalFields> {
  /** Identifies the form in `client.modal()`. Up to 100 characters. */
  id: string;
  title: string;
  /** One to five fields, by name. */
  fields: F;
}

/** @internal */
export function modalBody({ id, title, fields }: ModalOptions): RawModal {
  return {
    custom_id: id,
    title,
    components: Object.entries(fields).map(([name, field]) => ({
      type: 18,
      label: field.label,
      description: field.description,
      component: fieldBody(name, field),
    })),
  };
}

function isText(field: ModalFields[string]): field is ModalField {
  return field.type === undefined || field.type === "text";
}

function fieldBody(name: string, field: ModalFields[string]): RawTextInput | RawSelect | RawFileUpload {
  const { required } = field;
  if (isText(field)) {
    return {
      type: 4,
      custom_id: name,
      style: field.style === "paragraph" ? 2 : 1,
      required,
      placeholder: field.placeholder,
      value: field.value,
      min_length: field.minLength,
      max_length: field.maxLength,
    };
  }
  // Discord's own minimum is 1, also for fields that can be left empty.
  const min = field.min ?? (required === false ? 0 : undefined);
  if (field.type === "file") return { type: 19, custom_id: name, required, min_values: min, max_values: field.max };
  const { options, placeholder, max } = field;
  if (field.type === "select" && !options) throw new AypaError(`The menu "${name}" needs options`);
  return { ...select({ id: name, type: field.type === "select" ? undefined : field.type, options, placeholder, min, max }), required };
}
