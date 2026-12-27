import { AypaError } from "../errors.js";
import type { RawChoice, RawFileType, RawFormField, RawModal } from "../types/index.js";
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
  /** Which files can be picked: "image", "video", "audio", or extensions such as ".pdf". Only checks the name. */
  fileTypes?: readonly RawFileType[];
}

export interface ModalChoice {
  label: string;
  value: string;
  description?: string;
  /** Selected from the start. */
  default?: boolean;
}

/** Shows 2 to 10 options, of which the user picks one. */
export interface ModalRadioField extends FieldBase {
  type: "radio";
  options: readonly (string | ModalChoice)[];
}

/** Shows up to 10 options, of which the user can pick several. */
export interface ModalCheckboxesField extends FieldBase {
  type: "checkboxes";
  options: readonly (string | ModalChoice)[];
  /** Fewest options. Default: 1, or 0 if the field is not required. */
  min?: number;
  /** Most options. Default: all of them. */
  max?: number;
}

/** A single box to tick. For one that has to be ticked, use "checkboxes" with one option. */
export interface ModalCheckboxField extends Omit<FieldBase, "required"> {
  type: "checkbox";
  /** Ticked from the start. Default: false. */
  checked?: boolean;
}

/** Lets the user pick a color. */
export interface ModalColorField extends FieldBase {
  type: "color";
  /** The color that is selected at first, such as `0x439cfb`. */
  value?: number;
}

export type ModalFields = Record<
  string,
  | ModalField
  | ModalMenuField
  | ModalFileField
  | ModalRadioField
  | ModalCheckboxesField
  | ModalCheckboxField
  | ModalColorField
>;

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

function fieldBody(name: string, field: ModalFields[string]): RawFormField {
  if (field.type === "checkbox") return { type: 23, custom_id: name, default: field.checked };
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
  if (field.type === "color") return { type: 28, custom_id: name, required, default: field.value };
  if (field.type === "radio") return { type: 21, custom_id: name, required, options: field.options.map(choice) };
  // Discord's own minimum is 1, also for fields that can be left empty.
  const min = field.min ?? (required === false ? 0 : undefined);
  if (field.type === "file") {
    const { max, fileTypes } = field;
    return { type: 19, custom_id: name, required, min_values: min, max_values: max, file_types: fileTypes && [...fileTypes] };
  }
  if (field.type === "checkboxes") {
    return { type: 22, custom_id: name, required, options: field.options.map(choice), min_values: min, max_values: field.max };
  }
  const { options, placeholder, max } = field;
  if (field.type === "select" && !options) throw new AypaError(`The menu "${name}" needs options`);
  return { ...select({ id: name, type: field.type === "select" ? undefined : field.type, options, placeholder, min, max }), required };
}

function choice(option: string | ModalChoice): RawChoice {
  return typeof option === "string" ? { label: option, value: option } : option;
}
