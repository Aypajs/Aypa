export interface RawComponentEmoji {
  id?: string;
  name?: string;
  animated?: boolean;
}

export interface RawButton {
  type: 2;
  id?: number;
  /** 1 primary, 2 secondary, 3 success, 4 danger, 5 link, 6 premium. */
  style: 1 | 2 | 3 | 4 | 5 | 6;
  custom_id?: string;
  url?: string;
  sku_id?: string;
  label?: string;
  emoji?: RawComponentEmoji;
  disabled?: boolean;
}

export interface RawSelectOption {
  label: string;
  value: string;
  description?: string;
  emoji?: RawComponentEmoji;
  default?: boolean;
}

export interface RawSelect {
  /** 3 your own options, 5 users, 6 roles, 7 users and roles, 8 channels. */
  type: 3 | 5 | 6 | 7 | 8;
  id?: number;
  custom_id: string;
  /** Required for type 3. */
  options?: RawSelectOption[];
  /** Only for type 8. */
  channel_types?: number[];
  /** Only for types 5 to 8. */
  default_values?: { id: string; type: "user" | "role" | "channel" }[];
  placeholder?: string;
  min_values?: number;
  max_values?: number;
  disabled?: boolean;
  /** Only in forms. Default: true. */
  required?: boolean;
}

/** Only in forms. */
export interface RawFileUpload {
  type: 19;
  id?: number;
  custom_id: string;
  min_values?: number;
  max_values?: number;
  required?: boolean;
}

export interface RawTextInput {
  type: 4;
  id?: number;
  custom_id: string;
  /** 1 for one line, 2 for a large box. */
  style: 1 | 2;
  required?: boolean;
  placeholder?: string;
  value?: string;
  min_length?: number;
  max_length?: number;
}

export interface RawActionRow {
  type: 1;
  id?: number;
  components: (RawButton | RawSelect)[];
}

interface RawMedia {
  url: string;
}

export interface RawTextDisplay {
  type: 10;
  id?: number;
  content: string;
}

export interface RawThumbnail {
  type: 11;
  id?: number;
  media: RawMedia;
  description?: string | null;
  spoiler?: boolean;
}

export interface RawSection {
  type: 9;
  id?: number;
  components: RawTextDisplay[];
  accessory: RawButton | RawThumbnail;
}

export interface RawMediaGallery {
  type: 12;
  id?: number;
  items: { media: RawMedia; description?: string | null; spoiler?: boolean }[];
}

export interface RawFile {
  type: 13;
  id?: number;
  file: RawMedia;
  spoiler?: boolean;
}

export interface RawSeparator {
  type: 14;
  id?: number;
  divider?: boolean;
  spacing?: 1 | 2;
}

export interface RawContainer {
  type: 17;
  id?: number;
  components: (RawActionRow | RawTextDisplay | RawSection | RawMediaGallery | RawFile | RawSeparator)[];
  accent_color?: number | null;
  spoiler?: boolean;
}

/** Anything that can be at the top level of a message. All but rows need the components flag (`1 << 15`). */
export type RawMessageComponent =
  | RawActionRow
  | RawTextDisplay
  | RawSection
  | RawMediaGallery
  | RawFile
  | RawSeparator
  | RawContainer;

/** The body for opening a form. */
export interface RawModal {
  custom_id: string;
  title: string;
  components: { type: 18; label: string; description?: string; component: RawTextInput | RawSelect | RawFileUpload }[];
}
