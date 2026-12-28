import type { Client } from "../client.js";
import { AypaError } from "../errors.js";
import { checkSchedule, nextRun, type Schedule } from "./schedule.js";

/** Looks at the clock again after this, because computers sleep and clocks are changed. */
const LONGEST_WAIT = 60 * 60_000;

/** Something the bot does by itself at certain times. */
export interface TaskOptions extends Schedule {
  /** Different from those of other tasks. */
  name: string;
  /** What happens. Errors go to the "error" event. If it still runs the next time, that time is left out. */
  run(client: Client): unknown;
}

/** A task of the bot. */
export interface TaskInfo {
  /** The name of the task. */
  name: string;
  /** When it runs again. */
  next: Date;
  /** Whether it is running now. */
  running: boolean;
}

/** What the scheduler runs. Unlike for tasks of bots, `run()` also learns whether someone asked for it, and not the clock. */
export interface StoredTask extends Omit<TaskOptions, "run"> {
  run(client: Client, asked: boolean): unknown;
  /** Whether it can run several times at once. */
  overlaps?: boolean;
}

/** The bot's tasks, and the clock that starts them. */
export class Scheduler {
  /** By name. */
  readonly registered = new Map<string, StoredTask>();
  readonly #client: Client;
  readonly #start: (name: string, run: () => Promise<void>) => void;
  /** When each task runs next, and the settings that this was worked out from. */
  readonly #due = new Map<string, { time: number; settings: string }>();
  readonly #running = new Map<string, number>();
  #timer: NodeJS.Timeout | undefined;
  #active = false;

  constructor(client: Client, start: (name: string, run: () => Promise<void>) => void) {
    this.#client = client;
    this.#start = start;
  }

  add(task: StoredTask): void {
    if (this.registered.has(task.name)) throw new AypaError(`The task "${task.name}" already exists`);
    checkSchedule(task.name, task);
    this.registered.set(task.name, task);
    if (!this.#active) return;
    // Only this one, because a reload takes tasks off the list for a moment, and the others keep their time.
    this.#plan(task);
    this.#wait();
  }

  list(): TaskInfo[] {
    return [...this.registered.values()].map((task) => ({
      name: task.name,
      next: new Date(this.#due.get(task.name)?.time ?? nextRun(task, Date.now())),
      running: this.#running.has(task.name),
    }));
  }

  start(): void {
    this.#active = true;
    this.refresh();
  }

  stop(): void {
    this.#active = false;
    this.#due.clear();
    clearTimeout(this.#timer);
  }

  /** Takes over changes of the list. Tasks that are still the same keep their time. */
  refresh(): void {
    if (!this.#active) return;
    for (const name of this.#due.keys()) if (!this.registered.has(name)) this.#due.delete(name);
    for (const task of this.registered.values()) this.#plan(task);
    this.#wait();
  }

  #plan(task: StoredTask): void {
    const settings = JSON.stringify([task.every, task.at, task.on, task.timeZone]);
    if (this.#due.get(task.name)?.settings !== settings) this.#due.set(task.name, { time: nextRun(task, Date.now()), settings });
  }

  async run(name: string, asked = true): Promise<void> {
    const task = this.registered.get(name);
    if (!task) throw new AypaError(`There is no task "${name}"${this.registered.size ? `. The bot has ${[...this.registered.keys()].join(", ")}` : ""}`);
    this.#running.set(name, (this.#running.get(name) ?? 0) + 1);
    try {
      await task.run(this.#client, asked);
    } finally {
      const left = this.#running.get(name)! - 1;
      if (left) this.#running.set(name, left);
      else this.#running.delete(name);
    }
  }

  #wait(): void {
    clearTimeout(this.#timer);
    const next = Math.min(...[...this.#due].filter(([name]) => this.registered.has(name)).map(([, { time }]) => time));
    if (next === Infinity) return;
    // The connection keeps the bot running, not this.
    this.#timer = setTimeout(() => this.#tick(), Math.min(Math.max(next - Date.now(), 0), LONGEST_WAIT)).unref();
  }

  #tick(): void {
    const now = Date.now();
    for (const [name, due] of this.#due) {
      const task = this.registered.get(name);
      // While its file is loaded again, it is not there. It runs right after that.
      if (!task || due.time > now) continue;
      due.time = nextRun(task, now);
      if (task.overlaps || !this.#running.has(name)) this.#start(name, () => this.run(name, false));
    }
    this.#wait();
  }
}
