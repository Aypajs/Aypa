import type { RawMessageBody } from "../types/index.js";
import { partsOf, type SentFile } from "./messages.js";

const LAYOUT = 1 << 15;
/** Discord's limits for a whole message. */
const MAX_EMBED_TEXT = 6000;
const MAX_LAYOUT_TEXT = 4000;
const MAX_LAYOUT_PARTS = 40;
const MAX_ROWS = 5;
const MAX_TIMEOUT = 28 * 86_400_000;

/** An error from Discord, before it is known which request it is for. */
export class Refusal extends Error {
  constructor(
    readonly status: number,
    readonly code: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * The least and the most that Discord takes: characters of a text, items of a list, or a number itself.
 * "[]" stands for every item of a list. From Discord's API specification.
 */
type Limits = Readonly<Record<string, readonly [least: number, most: number]>>;

const MESSAGE: Limits = {
  "content": [0, 2000],
  "embeds": [0, 10],
  "embeds[].title": [0, 256],
  "embeds[].description": [0, 4096],
  "embeds[].fields": [0, 25],
  "embeds[].fields[].name": [1, 256],
  "embeds[].fields[].value": [1, 1024],
  "embeds[].footer.text": [0, 2048],
  "embeds[].author.name": [0, 256],
  "sticker_ids": [0, 3],
  "attachments": [0, 10],
  "poll.question.text": [1, 300],
  "poll.answers": [1, 10],
  "poll.answers[].poll_media.text": [1, 55],
  "poll.duration": [1, 768],
};

const CHOICES: Limits = { "options[].label": [1, 100], "options[].value": [1, 100], "options[].description": [0, 100] };
const MENU: Limits = { custom_id: [1, 100], placeholder: [0, 150], min_values: [0, 25], max_values: [1, 25] };

/** By the type of the component, in messages and forms. */
const COMPONENTS: Readonly<Record<number, Limits>> = {
  1: { components: [1, 5] },
  2: { custom_id: [1, 100], label: [0, 80], url: [0, 512] },
  3: { ...MENU, options: [1, 25], ...CHOICES },
  4: { custom_id: [1, 100], placeholder: [0, 100], value: [0, 4000], min_length: [0, 4000], max_length: [1, 4000] },
  5: MENU,
  6: MENU,
  7: MENU,
  8: MENU,
  10: { content: [1, 4000] },
  18: { label: [1, 45], description: [1, 100] },
};

const OPTION: Limits = { name: [1, 32], description: [1, 100], options: [0, 25], choices: [0, 25], "choices[].name": [1, 100], "choices[].value": [0, 6000] };

export const CHANNEL: Limits = {
  "name": [1, 100],
  "topic": [0, 4096],
  "bitrate": [8000, 384_000],
  "default_thread_rate_limit_per_user": [0, 21_600],
  "rate_limit_per_user": [0, 21_600],
  "available_tags": [0, 20],
  "available_tags[].name": [0, 50],
  "applied_tags": [0, 5],
};
export const ROLE: Limits = { name: [1, 100], color: [0, 0xffffff] };
export const MEMBER: Limits = { nick: [0, 32] };
export const BULK_DELETE: Limits = { messages: [2, 100] };
export const BAN: Limits = { delete_message_seconds: [0, 604_800] };
export const BULK_BAN: Limits = { ...BAN, user_ids: [1, 200] };
export const EVENT: Limits = { "name": [1, 100], "description": [1, 1000], "entity_metadata.location": [1, 100] };

export const WEBHOOK: Limits = { name: [1, 80] };
export const INVITE: Limits = { max_age: [0, 604_800], max_uses: [0, 100] };

export function refuse(code: number, message: string, status = 400): never {
  throw new Refusal(status, code, message);
}

/** Discord's error for a value that does not fit. */
export function invalid(path: string, why: string): never {
  refuse(50035, `Invalid Form Body - ${path}: ${why}`);
}

/** Every value in a path such as "embeds[].fields[].name", and where it is. */
function* valuesAt(value: unknown, path: string, before = ""): Generator<[unknown, string]> {
  if (value === undefined || value === null) return;
  const [, name, list, rest] = /^([^.[]*)(\[\])?\.?(.*)$/.exec(path)!;
  const inner = name ? (value as Record<string, unknown>)[name!] : value;
  const here = before && name ? `${before}.${name}` : before + name;
  if (list) for (const [i, item] of ((inner as unknown[] | undefined) ?? []).entries()) yield* rest ? valuesAt(item, rest, `${here}[${i}]`) : [[item, `${here}[${i}]`] as [unknown, string]];
  else if (rest) yield* valuesAt(inner, rest, here);
  else yield [inner, here];
}

/** Refuses what is too long, too short, too much or too little. */
export function checkLimits(body: unknown, limits: Limits, where = ""): void {
  for (const [path, [least, most]] of Object.entries(limits)) {
    for (const [value, at] of valuesAt(body, path, where)) {
      if (value === undefined || value === null) continue;
      const isNumber = typeof value === "number";
      const size = isNumber ? value : typeof value === "string" || Array.isArray(value) ? value.length : least;
      if (size >= least && size <= most) continue;
      if (isNumber) invalid(at, `Value should be ${size < least ? `greater than or equal to ${least}` : `less than or equal to ${most}`}.`);
      if (!size) invalid(at, "This field is required");
      invalid(at, `Must be ${least > size ? `${least} or more` : `${most} or fewer`} in length.`);
    }
  }
}

function checkComponents(components: readonly unknown[]): void {
  const ids = new Set<string>();
  for (const part of partsOf(components)) {
    const { type = 0, custom_id: id } = part;
    checkLimits(part, COMPONENTS[type] ?? {}, "components");
    if (type === 1 && (part.components as { type: number }[]).length > 1 && (part.components as { type: number }[]).some((inner) => inner.type >= 3 && inner.type <= 8)) {
      invalid("components", "A menu needs a row of its own.");
    }
    if (typeof id !== "string") continue;
    if (ids.has(id)) invalid("components", `Component custom id cannot be duplicated: "${id}"`);
    ids.add(id);
  }
}

/** For new messages and edits. `flags` are those of the message once it is changed. */
export function checkMessage(body: RawMessageBody, files: readonly SentFile[], isNew: boolean, flags = body.flags ?? 0): void {
  checkLimits(body, MESSAGE);
  const { embeds, components, content } = body;
  const embedTexts = (embeds ?? []).flatMap(({ title, description, footer, author, fields = [] }) => [title, description, footer?.text, author?.name, ...fields.flatMap(({ name, value }) => [name, value])]);
  if (embedTexts.reduce((sum, part) => sum + (part?.length ?? 0), 0) > MAX_EMBED_TEXT) invalid("embeds", `Embed size exceeds maximum size of ${MAX_EMBED_TEXT}`);
  if (components?.length) {
    checkComponents(components);
    if (flags & LAYOUT) {
      const parts = [...partsOf(components)];
      if (parts.length > MAX_LAYOUT_PARTS) invalid("components", `The total number of components cannot exceed ${MAX_LAYOUT_PARTS}`);
      const length = parts.reduce((sum, part) => sum + (part.type === 10 ? (part.content as string).length : 0), 0);
      if (length > MAX_LAYOUT_TEXT) invalid("components", `The total length of all texts cannot exceed ${MAX_LAYOUT_TEXT}`);
    } else if (components.length > MAX_ROWS) invalid("components", `Must be ${MAX_ROWS} or fewer in length.`);
  }
  const filled = content?.trim() || embeds?.length || components?.length || body.sticker_ids?.length || body.poll || body.shared_client_theme || files.length;
  if (isNew && !filled) refuse(50006, "Cannot send an empty message");
}

export function checkForm(form: { components: readonly unknown[] }): void {
  checkLimits(form, { custom_id: [1, 100], title: [1, 45], components: [1, 40] }, "data");
  checkComponents(form.components);
}

export function checkCommand(command: { type?: number; name: string; options?: unknown[] }): void {
  const { type = 1, name, options = [] } = command;
  checkLimits(command, type === 1 ? OPTION : { name: [1, 32] }, name);
  if (type === 1) checkNames(name, [command]);
  checkOptions(name, options as CommandOption[]);
}

type CommandOption = { name: string; required?: boolean; options?: CommandOption[] };

function checkOptions(where: string, options: readonly CommandOption[]): void {
  checkNames(where, options);
  for (const [i, option] of options.entries()) {
    checkLimits(option, OPTION, `${where}.${option.name}`);
    if (option.required && options[i - 1] && options[i - 1]!.required === false) invalid(`${where}.${option.name}`, "Required options must be placed before non-required options");
    if (option.options) checkOptions(`${where}.${option.name}`, option.options);
  }
}

/** From Discord's documentation. Letters that have a small form have to be small. */
function checkNames(where: string, named: readonly { name: string }[]): void {
  const names = new Set<string>();
  for (const { name } of named) {
    if (!/^[-_'\p{L}\p{N}\p{sc=Deva}\p{sc=Thai}]{1,32}$/u.test(name) || name !== name.toLowerCase()) invalid(`${where}.name`, `"${name}" does not fit. Use up to 32 small letters, numbers, "-" and "_"`);
    if (names.has(name)) invalid(where, `Two options have the name "${name}"`);
    names.add(name);
  }
}

export function checkTimeout(until: string | null | undefined): void {
  if (until && Date.parse(until) - Date.now() > MAX_TIMEOUT) invalid("communication_disabled_until", "Communication disabled timestamp must be no more than 28 days in the future.");
}
