import type { Translations } from "./registry.js";

/** A command the way Discord sends it. */
export interface RawCommand {
  id: string;
  type: number;
  name: string;
  options?: RawCommandOptionInfo[];
  [key: string]: unknown;
}

interface RawCommandOptionInfo {
  type: number;
  name: string;
  name_localizations?: Translations | null;
  options?: RawCommandOptionInfo[];
}

/** Everything Aypa sets. Discord adds more, such as IDs, and may add new fields at any time. */
const FIELDS = new Set([
  "type", "name", "name_localizations", "description", "description_localizations", "options", "default_member_permissions",
  "contexts", "integration_types", "nsfw", "required", "choices", "value", "autocomplete", "min_length", "max_length",
  "min_value", "max_value", "channel_types", "file_types",
]);
/** Lists where the order means nothing. */
const UNORDERED = new Set(["contexts", "integration_types", "channel_types", "file_types"]);

/** The ID of a slash command. For one with subcommands, the name has to include one: "tag add". */
export function findCommandId(commands: readonly RawCommand[], name: string): string | undefined {
  const [root, ...path] = name.split(" ");
  const command = commands.find((command) => command.type === 1 && command.name === root);
  const subcommands = (options: RawCommandOptionInfo[] = []) => options.filter(({ type }) => type <= 2);
  let next = subcommands(command?.options);
  for (const part of path) {
    const found = next.find((option) => option.name === part);
    if (!found) return undefined;
    next = subcommands(found.options);
  }
  return next.length ? undefined : command?.id;
}

/** Whether Discord already has exactly these commands. */
export function sameCommands(ours: readonly object[], theirs: readonly object[]): boolean {
  const list = (commands: readonly object[]) => JSON.stringify(commands.map((command) => JSON.stringify(plain(command))).sort());
  return list(ours) === list(theirs);
}

/** Leaves out what is not set, because Discord sends defaults for some of it and nothing for the rest. */
function plain(value: unknown, isTranslations = false): unknown {
  if (value === null || value === false || value === "") return undefined;
  if (typeof value !== "object") return value;
  if (Array.isArray(value)) return value.length ? value.map((item) => plain(item)) : undefined;
  const entries = Object.entries(value)
    .filter(([key]) => isTranslations || FIELDS.has(key))
    .map(([key, item]) => {
      const list = UNORDERED.has(key) && Array.isArray(item) ? [...item].sort() : item;
      return [key, plain(list, key.endsWith("_localizations"))] as const;
    })
    .filter(([, item]) => item !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : 1));
  return entries.length ? Object.fromEntries(entries) : undefined;
}
