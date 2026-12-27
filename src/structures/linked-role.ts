import type { Translations } from "../commands/registry.js";

/** What a server compares. For numbers and days, its admins choose what to compare with. */
const TYPES = {
  numberAtMost: 1,
  numberAtLeast: 2,
  numberIs: 3,
  numberIsNot: 4,
  daysAgoAtLeast: 5,
  daysAgoAtMost: 6,
  isTrue: 7,
  isFalse: 8,
} as const;

/** Something that server admins can require for a role, such as "Level: at least …". */
export interface LinkedRoleField {
  /** Up to 50 characters from a-z, 0-9 and "_". */
  key: string;
  /** How Discord compares the value. */
  type: keyof typeof TYPES;
  /** Up to 100 characters. */
  name: string;
  /** Up to 200 characters. */
  description: string;
  /** The name in other languages, such as `{ de: "…" }`. */
  nameTranslations?: Translations;
  /** The description in other languages, such as `{ de: "…" }`. */
  descriptionTranslations?: Translations;
}

export interface LinkedRoleOptions {
  /** Your website or game, shown on the person's profile. Up to 50 characters. */
  platformName?: string;
  /** Their name there. Up to 100 characters. */
  username?: string;
  /** The person's values by the `key` of the field. */
  values?: Readonly<Record<string, number | boolean | Date>>;
}

interface RawLinkedRoleField {
  key: string;
  type: number;
  name: string;
  description: string;
  name_localizations?: Translations | null;
  description_localizations?: Translations | null;
}

export function linkedRoleFieldBody(field: LinkedRoleField): RawLinkedRoleField {
  return {
    key: field.key,
    type: TYPES[field.type],
    name: field.name,
    description: field.description,
    name_localizations: field.nameTranslations,
    description_localizations: field.descriptionTranslations,
  };
}

export function readLinkedRoleField(raw: RawLinkedRoleField): LinkedRoleField {
  return {
    key: raw.key,
    type: (Object.keys(TYPES) as LinkedRoleField["type"][]).find((type) => TYPES[type] === raw.type)!,
    name: raw.name,
    description: raw.description,
    ...(raw.name_localizations && { nameTranslations: raw.name_localizations }),
    ...(raw.description_localizations && { descriptionTranslations: raw.description_localizations }),
  };
}

export function linkedRoleBody({ platformName, username, values = {} }: LinkedRoleOptions) {
  // Discord wants texts for everything, with 1 for true.
  const text = (value: number | boolean | Date) => (value instanceof Date ? value.toISOString() : String(Number(value)));
  return {
    platform_name: platformName,
    platform_username: username,
    metadata: Object.fromEntries(Object.entries(values).map(([key, value]) => [key, text(value)])),
  };
}
