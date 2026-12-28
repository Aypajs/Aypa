import type { Locale, Translations } from "./commands/registry.js";
import { AypaError } from "./errors.js";

/** The name of a text that Aypa itself shows to people. Add them to your languages to translate or change them. */
export type OwnTextName =
  | "aypa.ownerOnly"
  | "aypa.denied"
  | "aypa.permissions"
  | "aypa.memberPermissions"
  | "aypa.guildOnly"
  | "aypa.nsfw"
  | "aypa.option"
  | "aypa.usage"
  | "aypa.cooldown"
  | "aypa.failed"
  | "aypa.notForYou"
  | "aypa.back"
  | "aypa.next"
  | "aypa.yes"
  | "aypa.no";

/** @internal */
export const OWN_TEXTS: Readonly<Record<OwnTextName, string>> = {
  "aypa.ownerOnly": "Only the owner of this bot can use this command.",
  "aypa.denied": "You cannot use this command.",
  "aypa.permissions": "I need more permissions in this channel for that: {permissions}.",
  "aypa.memberPermissions": "You need more permissions in this channel for that: {permissions}.",
  "aypa.guildOnly": "This command only works in servers.",
  "aypa.nsfw": "This command only works in age-restricted channels.",
  "aypa.option": "Something is missing or does not fit for {option}: {description}",
  "aypa.usage": "Use it like this: {usage}",
  "aypa.cooldown": "You can use this again {time}.",
  "aypa.failed": "Something went wrong. Please try again later.",
  "aypa.notForYou": "These buttons are not for you.",
  "aypa.back": "Back",
  "aypa.next": "Next",
  "aypa.yes": "Yes",
  "aypa.no": "No",
};

/**
 * A text that depends on the number `count`. Every language uses the forms it needs, and `other` for
 * everything else: English has `one` and `other`.
 */
export type PluralText = { readonly [F in "zero" | "one" | "two" | "few" | "many"]?: string } & { readonly other: string };

/** The texts of one language, by name. `{name}` stands for a value. */
export type LanguageTexts = { readonly [name: string]: string | PluralText };

/**
 * The type for another language: `const german: Translated<typeof english> = { … }`. Finds names that do
 * not exist in your main language. Texts may be missing, and then people see the main language.
 */
export type Translated<T extends LanguageTexts> = { readonly [K in keyof T | OwnTextName]?: string | PluralText };

/** The names in curly brackets of a text. */
type NamesIn<T> = T extends `${string}{${infer Name}}${infer Rest}` ? Name | NamesIn<Rest> : never;
type NeededNames<T> = T extends string ? NamesIn<T> : NamesIn<T[keyof T]> | "count";
type NeededValues<T> = { [N in NeededNames<T>]: N extends "count" ? number : string | number | bigint | object };
/** Texts that TypeScript only knows as `string` accept any values. */
type ValuesOf<T> = string extends T
  ? [values?: Record<string, unknown>]
  : T extends string
    ? [NeededNames<T>] extends [never] ? [] : [values: NeededValues<T>]
    : string extends T[keyof T] ? [values: Record<string, unknown> & { count: number }] : [values: NeededValues<T>];

/** Who or what a text is for: an interaction, a server, a language such as `"de"`, or nothing for the main language. */
export type LanguageSource = { readonly locale: string } | string | null | undefined;

/** The texts of a bot in all its languages. Made by `languages()`. */
export interface Texts<T extends LanguageTexts = LanguageTexts> {
  /**
   * A text in the language of an interaction or a server. Falls back to a similar language, such as
   * British to American English, and then to the main language.
   */
  <K extends keyof T & string>(language: LanguageSource, name: K, ...values: ValuesOf<T[K]>): string;
  /** The main language. */
  readonly main: Locale;
  /** All languages of the bot, the main one first. */
  readonly locales: readonly Locale[];
  /** A text in all languages but the main one, for `descriptionTranslations` and the like. */
  all<K extends keyof T & string>(name: K, ...values: ValuesOf<T[K]>): Translations;
}

/** @internal */
export const LOCALES: ReadonlySet<string> = new Set<Locale>([
  "id", "da", "de", "en-GB", "en-US", "es-ES", "es-419", "fr", "hr", "it", "lt", "hu", "nl", "no", "pl", "pt-BR", "ro", "fi",
  "sv-SE", "vi", "tr", "cs", "el", "bg", "ru", "uk", "hi", "th", "zh-CN", "ja", "zh-TW", "ko",
]);

type Values = Record<string, unknown>;

/**
 * Puts the texts of your bot in several languages together. Mistakes, such as a value that does not
 * exist in the main language, throw an error right away.
 *
 * ```js
 * const texts = languages("en-US", {
 *   "en-US": { welcome: "Welcome, {name}!" },
 *   de: { welcome: "Willkommen, {name}!" },
 * });
 * texts(interaction, "welcome", { name: "Anna" });
 * ```
 */
export function languages<const A extends { readonly [K in Locale]?: LanguageTexts }, const L extends keyof A & Locale>(
  main: L,
  all: A,
): Texts<Extract<A[L], LanguageTexts>> {
  const known = new Map<string, LanguageTexts>();
  const mainTexts = all[main] as LanguageTexts | undefined;
  if (!mainTexts) throw new AypaError(`There are no texts for the main language "${main}"`);
  known.set(main, mainTexts);
  for (const [locale, texts] of Object.entries(all as Record<string, LanguageTexts>)) {
    if (!LOCALES.has(locale)) throw new AypaError(`Discord has no language "${locale}". English is "en-US", and German is "de"`);
    check(locale, texts, mainTexts);
    known.set(locale, texts);
  }
  const locales = [...known.keys()] as Locale[];

  const find = (locale: string | undefined, name: string): string | undefined => {
    const similar = locale?.split("-")[0];
    for (const candidate of [locale, ...locales.filter((other) => other.split("-")[0] === similar), main]) {
      if (candidate !== undefined && has(known.get(candidate), name)) return candidate;
    }
    return undefined;
  };
  const texts = (language: LanguageSource, name: string, values?: Values): string => {
    const locale = find(typeof language === "string" ? language : language?.locale, name);
    if (locale !== undefined) return fill(known.get(locale)![name]!, name, locale, values);
    if (isOwn(name)) return fill(OWN_TEXTS[name], name, "en-US", values);
    throw new AypaError(`There is no text "${name}"`);
  };
  const translations = (name: string, values?: Values): Translations => {
    if (!has(mainTexts, name)) throw new AypaError(`There is no text "${name}"`);
    return Object.fromEntries(
      locales.filter((locale) => locale !== main && has(known.get(locale), name)).map((locale) => [locale, fill(known.get(locale)![name]!, name, locale, values)]),
    );
  };
  return Object.assign(texts, { main, locales, all: translations }) as unknown as Texts<Extract<A[L], LanguageTexts>>;
}

/** One of Aypa's own texts, in the person's language if the bot has it. */
export function ownText(texts: Texts | undefined, language: LanguageSource, name: OwnTextName, values?: Values): string {
  return texts ? (texts as (language: LanguageSource, name: string, values?: Values) => string)(language, name, values) : fill(OWN_TEXTS[name], name, "en-US", values);
}

function check(locale: string, texts: LanguageTexts, main: LanguageTexts): void {
  for (const [name, text] of Object.entries(texts)) {
    // The bot may leave Aypa's own texts out of its main language.
    const original = has(main, name) ? main[name] : isOwn(name) ? OWN_TEXTS[name] : undefined;
    if (original === undefined) throw new AypaError(`"${name}" is in "${locale}", but not in the main language`);
    if (name.startsWith("aypa.") && !isOwn(name)) throw new AypaError(`Aypa has no text "${name}". It has ${Object.keys(OWN_TEXTS).join(", ")}`);
    if (typeof text !== "string" && typeof text?.other !== "string") {
      throw new AypaError(`"${name}" in "${locale}" has to be a text, or have a text as "other"`);
    }
    const allowed = new Set([...namesIn(isOwn(name) ? OWN_TEXTS[name] : original), ...(typeof original === "string" ? [] : ["count"])]);
    if (typeof text !== "string" && !allowed.has("count")) {
      throw new AypaError(`"${name}" in "${locale}" depends on "count", but the text in the main language has no {count}`);
    }
    const unknown = namesIn(text).find((value) => !allowed.has(value));
    if (unknown !== undefined) throw new AypaError(`"${name}" in "${locale}" has {${unknown}}, but the text in the main language does not`);
  }
}

function namesIn(text: string | PluralText): string[] {
  const forms = typeof text === "string" ? [text] : Object.values(text);
  return forms.flatMap((form) => [...form.matchAll(/\{([^{}]*)\}/g)].map(([, name]) => name!));
}

function fill(text: string | PluralText, name: string, locale: string, values: Values = {}): string {
  if (typeof text !== "string") {
    if (typeof values.count !== "number") throw new AypaError(`The text "${name}" needs a number as "count"`);
    text = text[new Intl.PluralRules(locale).select(values.count)] ?? text.other;
  }
  return text.replace(/\{([^{}]*)\}/g, (_, value: string) => {
    if (!has(values, value) || values[value] === undefined) throw new AypaError(`The text "${name}" needs a value for {${value}}`);
    return String(values[value]);
  });
}

function has(object: object | undefined, name: string): boolean {
  return object !== undefined && Object.hasOwn(object, name);
}

function isOwn(name: string): name is OwnTextName {
  return Object.hasOwn(OWN_TEXTS, name);
}
