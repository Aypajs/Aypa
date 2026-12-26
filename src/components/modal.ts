import type { RawModal } from "../types/index.js";

export interface ModalField {
  label: string;
  description?: string;
  /** "short" is one line, "paragraph" is a large box. Default: "short". */
  style?: "short" | "paragraph";
  /** Default: true. */
  required?: boolean;
  placeholder?: string;
  /** Text that is already filled in. */
  value?: string;
  minLength?: number;
  maxLength?: number;
}

export interface ModalOptions {
  /** Identifies the form in `client.modal()`. Up to 100 characters. */
  id: string;
  title: string;
  /** One to five text fields, by name. */
  fields: Record<string, ModalField>;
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
      component: {
        type: 4,
        custom_id: name,
        style: field.style === "paragraph" ? 2 : 1,
        required: field.required,
        placeholder: field.placeholder,
        value: field.value,
        min_length: field.minLength,
        max_length: field.maxLength,
      },
    })),
  };
}
