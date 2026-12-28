import { AypaError } from "../errors.js";
import { checkValue, database, together } from "./database.js";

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
    const row = database().prepare("SELECT value FROM saved WHERE name = ? AND id = ?").get(name, key);
    return row && (JSON.parse(row.value as string) as Partial<T>);
  };
  const complete = (saved: Partial<T> = {}): T => ({ ...structuredClone(defaults), ...saved });
  const change = (id: StorageId, decide: (value: T) => object): T => {
    const key = keyOf(id);
    return together(() => {
      const saved = read(key) ?? {};
      const changes = decide(complete(saved));
      if (typeof changes !== "object" || changes === null || "then" in changes) {
        throw new AypaError(`update() of the storage "${name}" needs a function that returns the changes right away, not later`);
      }
      for (const [field, value] of Object.entries(changes)) {
        if (!Object.hasOwn(defaults, field)) throw new AypaError(`The storage "${name}" has no "${field}". It has ${Object.keys(defaults).join(", ")}`);
        if (value !== undefined) checkValue(value, field);
      }
      // Leaves out what is undefined, so that the default comes back.
      const value = JSON.stringify({ ...saved, ...changes });
      database().prepare("INSERT INTO saved (name, id, value) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET value = excluded.value").run(name, key, value);
      return complete(JSON.parse(value) as Partial<T>);
    });
  };

  return {
    get: (id) => complete(read(keyOf(id))),
    has: (id) => read(keyOf(id)) !== undefined,
    set: (id, changes) => change(id, () => changes),
    update: change,
    delete: (id) => database().prepare("DELETE FROM saved WHERE name = ? AND id = ?").run(name, keyOf(id)).changes > 0,
    clear: () => void database().prepare("DELETE FROM saved WHERE name = ?").run(name),
    list({ within, sortBy, limit = -1 } = {}) {
      if (sortBy !== undefined && !Object.hasOwn(defaults, sortBy)) throw new AypaError(`The storage "${name}" has no "${sortBy}". It has ${Object.keys(defaults).join(", ")}`);
      if (!Number.isInteger(limit)) throw new AypaError(`"limit" has to be a whole number, got ${limit}`);
      const start = within === undefined ? "" : `${keyOf(within)}:`;
      const initial = sortBy === undefined ? null : (defaults[sortBy] as unknown);
      const fallback = typeof initial === "number" || typeof initial === "string" ? initial : null;
      // ";" comes right after ":", so this finds everything that starts with the ID.
      const rows = database()
        .prepare(
          `SELECT id, value FROM saved WHERE name = :name AND id >= :start AND (:end = '' OR id < :end)
           ORDER BY ${sortBy === undefined ? "" : "coalesce(json_extract(value, :field), :fallback) DESC, "}id LIMIT :limit`,
        )
        .all({ name, start, end: start && `${start.slice(0, -1)};`, limit, ...(sortBy !== undefined && { field: `$.${JSON.stringify(sortBy)}`, fallback }) });
      return rows.map(({ id, value }) => ({ ids: (id as string).split(":"), value: complete(JSON.parse(value as string) as Partial<T>) }));
    },
  };
}

function keyOf(id: StorageId): string {
  const parts = typeof id === "string" ? [id] : id;
  if (!Array.isArray(parts) || !parts.length || parts.some((part) => typeof part !== "string" || !part || part.includes(":"))) {
    throw new AypaError("Something is saved for an ID, such as guild.id, or for several, such as [guild.id, user.id]. IDs are texts without a colon");
  }
  return parts.join(":");
}
