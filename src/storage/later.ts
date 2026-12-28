import type { Client } from "../client.js";
import type { Setup } from "../commands/folder.js";
import { AypaError, toError } from "../errors.js";
import { type Duration, lengthOf } from "../tasks/schedule.js";
import type { StoredTask, TaskOptions } from "../tasks/scheduler.js";
import { checkValue, database } from "./database.js";

/** How often to start something that ended the whole bot. */
const MAX_TRIES = 3;

/** The IDs of those that are running in this process. Not in `later()`, because a reload calls that again. */
const running = new Set<number>();

/** Something that waits for its time. */
export interface LaterEntry<T> {
  /** To cancel it. */
  id: number;
  /** When it runs. */
  due: Date;
  /** What you gave it. */
  data: T;
}

export interface LaterOptions<T> {
  /** Different from those of other tasks. Keep it, or what is already waiting is not found anymore. */
  name: string;
  /**
   * What happens when the time has come, or right after the start if the bot was off then. Runs once, also
   * if it fails. Errors go to the "error" event.
   */
  run(client: Client, data: T, entry: LaterEntry<T>): unknown;
}

/** A task that runs once for each time you ask for it. Made by `later()`, and loaded like a command. */
export interface Later<T> extends Setup {
  /** Runs it after a while: `reminder.in({ minutes: 10 }, { … })`. */
  in(duration: Duration, data: T): LaterEntry<T>;
  /** Runs it at a time. If that is over, it runs right away. */
  at(time: Date, data: T): LaterEntry<T>;
  /** Everything that still waits, the next one first. */
  list(): LaterEntry<T>[];
  /** Returns whether it was still waiting. */
  cancel(id: number): boolean;
}

/**
 * Something the bot does once at a later time, such as a reminder. What is waiting is saved, so it also
 * happens after a restart.
 *
 * ```js
 * const reminder = later({
 *   name: "reminder",
 *   run: (client, { channelId, text }) => client.sendMessage(channelId, text),
 * });
 * reminder.in({ hours: 1 }, { channelId, text: "Time to go!" });
 * ```
 */
export function later<T>({ name, run }: LaterOptions<T>): Later<T> {
  if (!name) throw new AypaError("A task needs a name");
  const add = (due: number, data: T): LaterEntry<T> => {
    if (!Number.isFinite(due)) throw new AypaError(`"${name}" needs a valid date`);
    checkValue(data, "data");
    const saved = JSON.stringify(data);
    const { lastInsertRowid: id } = database().prepare("INSERT INTO later (name, due, data) VALUES (?, ?, ?)").run(name, Math.round(due), saved);
    return { id: Number(id), due: new Date(due), data: JSON.parse(saved) as T };
  };
  const waiting = (until = Number.MAX_SAFE_INTEGER): (LaterEntry<T> & { tries: number })[] =>
    database()
      .prepare("SELECT id, due, data, tries FROM later WHERE name = ? AND due <= ? ORDER BY due, id")
      .all(name, until)
      .map(({ id, due, data, tries }) => ({ id: Number(id), due: new Date(Number(due)), data: JSON.parse(data as string) as T, tries: Number(tries) }));
  const remove = (id: number) => database().prepare("DELETE FROM later WHERE id = ? AND name = ?").run(id, name).changes > 0;

  const runOne = async (client: Client, { tries, ...entry }: LaterEntry<T> & { tries: number }): Promise<void> => {
    // If the bot ends in the middle, it runs again after the start. If this cannot be saved, it stays for the next time.
    database().prepare("UPDATE later SET tries = tries + 1 WHERE id = ?").run(entry.id);
    running.add(entry.id);
    try {
      if (tries >= MAX_TRIES) throw new AypaError(`"${name}" was started ${tries} times without coming to an end, so Aypa leaves it out`);
      await run(client, entry.data, entry);
    } catch (error) {
      client.emit("error", toError(error));
    } finally {
      remove(entry.id);
      running.delete(entry.id);
    }
  };
  const task: StoredTask = {
    name,
    // Another process may have added something, so looking is simpler than being told. It takes no time.
    every: { seconds: 1 },
    overlaps: true,
    async run(client, asked) {
      const due = waiting(asked ? undefined : Date.now()).filter(({ id }) => !running.has(id));
      await Promise.all(due.map((entry) => runOne(client, entry)));
    },
  };
  const setup: Setup = (client) => {
    // Finds out right away if this version of Node.js cannot save anything.
    database();
    client.task(task as TaskOptions);
  };
  return Object.assign(setup, {
    in: (duration: Duration, data: T) => add(Date.now() + lengthOf(duration), data),
    at: (time: Date, data: T) => add(time.getTime(), data),
    list: () => waiting().map(({ tries: _, ...entry }) => entry),
    cancel: remove,
  });
}

