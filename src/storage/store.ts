import { AypaError } from "../errors.js";
import { checkValue, prepared, together } from "./database.js";

/** What something is saved for: the ID of a server or person, or several: `[guild.id, user.id]`. */
export type StorageId = string | readonly string[];

export interface ListOptions<T> {
  /** Only what is saved under this ID: with `[guild.id, user.id]`, the ID of the server finds all of its people. */
  within?: StorageId;
  /** The highest or last value of this comes first. Default: in the order of the IDs. */
  sortBy?: keyof T & string;
  /** The most entries. Default: all. */
  limit?: number;
}

export interface CountOptions<T> {
  /** Only what is saved under this ID: with `[guild.id, user.id]`, the ID of the server finds all of its people. */
  within?: StorageId;
  /** Only those with more than this: `{ points: 500 }`. */
  above?: { [K in keyof T as T[K] extends number ? K : never]?: number };
}

/** One entry of a storage. */
export interface StorageEntry<T> {
  /** The parts of the ID: `[guildId, userId]`. */
  ids: string[];
  /** What is saved, with the defaults for the rest. */
  value: T;
}

/** Saves something for each server or person. Made by `storage()`. */
export interface Storage<T extends object> {
  /** What is saved for an ID, with the defaults for the rest. */
  get(id: StorageId): T;
  /** Whether something is saved for an ID. */
  has(id: StorageId): boolean;
  /** Changes what you name, and keeps the rest. `undefined` brings a default back. Returns everything. */
  set(id: StorageId, changes: { [K in keyof T]?: T[K] | undefined }): T;
  /**
   * Changes something that depends on what is there, such as points: `({ points }) => ({ points: points + 1 })`.
   * No other process can change it in between.
   */
  update(id: StorageId, change: (value: T) => { [K in keyof T]?: T[K] | undefined }): T;
  /** Forgets an ID. Returns whether something was saved. */
  delete(id: StorageId): boolean;
  /** Everything that is saved, for example for a list of the best. */
  list(options?: ListOptions<T>): StorageEntry<T>[];
  /**
   * How many are saved. Much faster than `list()`, for example to find out someone's place:
   * `count({ within: guild.id, above: { points } }) + 1`.
   */
  count(options?: CountOptions<T>): number;
  /** Forgets everything in this storage. */
  clear(): void;
}

/**
 * Keeps settings, points and the like for each server or person, also after a restart. The defaults are what
 * you get for those with nothing saved.
 *
 * ```js
 * export const settings = storage("settings", { welcomeChannel: "", language: "en-US" });
 * settings.set(guild.id, { welcomeChannel: channel.id });
 * settings.get(guild.id).welcomeChannel;
 * ```
 */
export function storage<T extends object>(name: string, defaults: T): Storage<T> {
  if (!name) throw new AypaError("A storage needs a name");
  checkValue(defaults, name);

  const read = (key: string): Partial<T> | undefined => {
    const row = prepared("SELECT value FROM saved WHERE name = ? AND id = ?").get(name, key);
    return row && (JSON.parse(row.value as string) as Partial<T>);
  };
  // Only lists and objects could be changed by accident, and copying takes a while.
  const simple = Object.values(defaults).every((value) => typeof value !== "object" || value === null);
  const complete = (saved: Partial<T> = {}): T => ({ ...(simple ? defaults : structuredClone(defaults)), ...saved });
  const requireField = (field: string) => {
    if (!Object.hasOwn(defaults, field)) throw new AypaError(`The storage "${name}" has no "${field}". It has ${Object.keys(defaults).join(", ")}`);
  };
  const change = (id: StorageId, decide: (value: T) => object): T => {
    const key = keyOf(id);
    return together(() => {
      const saved = read(key) ?? {};
      const changes = decide(complete(saved));
      if (typeof changes !== "object" || changes === null || "then" in changes) {
        throw new AypaError(`update() of the storage "${name}" needs a function that returns the changes right away, not later`);
      }
      for (const [field, value] of Object.entries(changes)) {
        requireField(field);
        if (value !== undefined) checkValue(value, field);
      }
      // Leaves out what is undefined, so that the default comes back.
      const value = JSON.stringify({ ...saved, ...changes });
      prepared("INSERT INTO saved (name, id, value) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET value = excluded.value").run(name, key, value);
      return complete(JSON.parse(value) as Partial<T>);
    });
  };

  return {
    get: (id) => complete(read(keyOf(id))),
    has: (id) => read(keyOf(id)) !== undefined,
    set: (id, changes) => change(id, () => changes),
    update: change,
    delete: (id) => prepared("DELETE FROM saved WHERE name = ? AND id = ?").run(name, keyOf(id)).changes > 0,
    clear: () => void prepared("DELETE FROM saved WHERE name = ?").run(name),
    list({ within, sortBy, limit = -1 } = {}) {
      if (sortBy !== undefined) requireField(sortBy);
      if (!Number.isInteger(limit)) throw new AypaError(`"limit" has to be a whole number, got ${limit}`);
      const initial = sortBy === undefined ? null : (defaults[sortBy] as unknown);
      const fallback = typeof initial === "number" || typeof initial === "string" ? initial : null;
      const rows = prepared(
        `SELECT id, value FROM saved WHERE ${WITHIN}
         ORDER BY ${sortBy === undefined ? "" : "coalesce(json_extract(value, :field), :fallback) DESC, "}id LIMIT :limit`,
      ).all({ name, ...range(within), limit, ...(sortBy !== undefined && { field: pathOf(sortBy), fallback }) });
      return rows.map(({ id, value }) => ({ ids: (id as string).split(":"), value: complete(JSON.parse(value as string) as Partial<T>) }));
    },
    count({ within, above = {} } = {}) {
      const values: Record<string, string | number> = { name, ...range(within) };
      const conditions = Object.entries<number | undefined>(above).filter(([, least]) => least !== undefined).map(([field, least], i) => {
        requireField(field);
        const initial = (defaults as Record<string, unknown>)[field];
        if (typeof initial !== "number" || !Number.isFinite(least)) throw new AypaError(`"above" compares numbers, such as { points: 500 }. "${field}" cannot be more than ${least}`);
        Object.assign(values, { [`field${i}`]: pathOf(field), [`fallback${i}`]: initial, [`least${i}`]: least });
        return ` AND coalesce(json_extract(value, :field${i}), :fallback${i}) > :least${i}`;
      });
      return Number(prepared(`SELECT count(*) AS count FROM saved WHERE ${WITHIN}${conditions.join("")}`).get(values)!.count);
    },
  };
}

/** Finds everything that starts with an ID. */
const WITHIN = "name = :name AND id >= :start AND (:end = '' OR id < :end)";

/** ";" comes right after ":", so it is the end of everything that starts with the ID. */
function range(within?: StorageId): { start: string; end: string } {
  const id = within === undefined ? "" : keyOf(within);
  return { start: id && `${id}:`, end: id && `${id};` };
}

/** Where SQLite finds a value. */
const pathOf = (field: string) => `$.${JSON.stringify(field)}`;

function keyOf(id: StorageId): string {
  const parts = typeof id === "string" ? [id] : id;
  if (!Array.isArray(parts) || !parts.length || parts.some((part) => typeof part !== "string" || !part || part.includes(":"))) {
    throw new AypaError("Something is saved for an ID, such as guild.id, or for several, such as [guild.id, user.id]. IDs are texts without a colon");
  }
  return parts.join(":");
}
