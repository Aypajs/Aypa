import { AypaError } from "../errors.js";

/** A day of the week, for tasks. */
export type Weekday = "monday" | "tuesday" | "wednesday" | "thursday" | "friday" | "saturday" | "sunday";

const WEEKDAYS: readonly Weekday[] = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** A length of time. The parts are added up. */
export interface Duration {
  /** Seconds. */
  seconds?: number;
  /** Minutes. */
  minutes?: number;
  /** Hours. */
  hours?: number;
  /** Days of 24 hours. */
  days?: number;
}

/** When a task runs. */
export interface Schedule {
  /**
   * How often: at every full `"minute"` or `"hour"`, once a `"day"`, `"week"` or `"month"`, or again and again
   * after a while: `{ minutes: 10 }`, which starts to count when the bot does.
   */
  every: "minute" | "hour" | "day" | "week" | "month" | Duration;
  /** The time of the day, such as `"09:00"`. For every hour, the minute: `":30"`. Default: `"00:00"`. */
  at?: string;
  /** For every week, one or more days, such as `"monday"`. For every month, the day from 1 to 31. Default: Monday, or the first. */
  on?: Weekday | readonly Weekday[] | number;
  /** The time zone of `at`, such as `"Europe/Berlin"`. Default: the one of the computer. */
  timeZone?: string;
}

/** Milliseconds. */
export function lengthOf({ seconds = 0, minutes = 0, hours = 0, days = 0 }: Duration): number {
  const isValid = [seconds, minutes, hours, days].every((part) => typeof part === "number" && part >= 0 && part < Infinity);
  if (!isValid) throw new AypaError("A duration needs numbers from 0, such as { minutes: 10 }");
  return (seconds + 60 * (minutes + 60 * (hours + 24 * days))) * 1000;
}

/** Finds mistakes. */
export function checkSchedule(name: string, { every, at, on, timeZone }: Schedule): void {
  const fail = (reason: string): never => {
    throw new AypaError(`The task "${name}" ${reason}`);
  };
  if (typeof every === "object") {
    if (lengthOf(every) < 1000) fail("has to wait at least a second between two runs");
    if (at !== undefined || on !== undefined || timeZone !== undefined) fail('can only have "at", "on" and "timeZone" with every "hour", "day", "week" or "month"');
    return;
  }
  if (!["minute", "hour", "day", "week", "month"].includes(every)) fail(`cannot run every "${every}". Use "minute", "hour", "day", "week", "month", or something like { minutes: 10 }`);
  if (at !== undefined && every === "minute") fail('runs every full minute, so it cannot have "at"');
  if (at !== undefined && every === "hour" && !/^:[0-5]\d$/.test(at)) fail(`runs every hour, so "at" has to be a minute such as ":30", not "${at}"`);
  if (at !== undefined && every !== "hour" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(at)) fail(`needs a time such as "09:00", not "${at}"`);
  if (on !== undefined && every !== "week" && every !== "month") fail('can only have "on" with every "week" or "month"');
  if (on !== undefined && every === "month" && !(typeof on === "number" && Number.isInteger(on) && on >= 1 && on <= 31)) fail(`needs a day from 1 to 31 as "on"`);
  if (on !== undefined && every === "week") {
    const days = typeof on === "object" ? on : [on];
    if (!days.length || days.some((day) => !WEEKDAYS.includes(day as Weekday))) fail(`needs days such as "monday" as "on"`);
  }
  if (timeZone !== undefined) {
    try {
      partsIn(timeZone);
    } catch {
      fail(`has the time zone "${timeZone}", which does not exist. They look like "Europe/Berlin"`);
    }
  }
}

/** The first time after `after`, in milliseconds since 1970. */
export function nextRun({ every, at, on, timeZone }: Schedule, after: number): number {
  if (typeof every === "object") return after + lengthOf(every);
  if (every === "minute") return (Math.floor(after / MINUTE) + 1) * MINUTE;
  const read = partsIn(timeZone);
  if (every === "hour") {
    const next = (Math.floor(after / MINUTE) + 1) * MINUTE;
    const minute = Number(at?.slice(1) ?? 0);
    return next + ((minute - new Date(read(next)).getUTCMinutes() + 60) % 60) * MINUTE;
  }
  const [hours = 0, minutes = 0] = (at ?? "00:00").split(":").map(Number);
  const today = Math.floor(read(after) / DAY);
  // Starts yesterday, because the clock may just have been set back over midnight.
  for (let day = today - 1; ; day++) {
    if (!fits(new Date(day * DAY), every, on)) continue;
    const time = instantOf(day * DAY + (hours * 60 + minutes) * MINUTE, read);
    if (time > after) return time;
  }
}

function fits(date: Date, every: "day" | "week" | "month", on: Schedule["on"]): boolean {
  if (every === "day") return true;
  if (every === "week") {
    const days = typeof on === "object" ? on : [on ?? "monday"];
    return days.includes(WEEKDAYS[date.getUTCDay()]!);
  }
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  // Shorter months have no 31st, so it is their last day.
  return date.getUTCDate() === Math.min(typeof on === "number" ? on : 1, last);
}

/** What a clock on the wall shows at a time, as if it was UTC. */
type Clock = (time: number) => number;

const clocks = new Map<string | undefined, Clock>();

function partsIn(timeZone: string | undefined): Clock {
  let clock = clocks.get(timeZone);
  if (clock) return clock;
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
  });
  clock = (time) => {
    const parts = Object.fromEntries(format.formatToParts(time).map(({ type, value }) => [type, Number(value)])) as Record<string, number>;
    return Date.UTC(parts.year!, parts.month! - 1, parts.day, parts.hour, parts.minute, parts.second);
  };
  clocks.set(timeZone, clock);
  return clock;
}

/**
 * When a clock on the wall shows something. Clocks are changed twice a year in many places: a time that is
 * skipped then counts as an hour later, and of one that comes twice, only the first counts.
 */
function instantOf(shown: number, read: Clock): number {
  const [before, later] = [shown - DAY, shown + DAY].map((time) => shown - (read(time) - time)) as [number, number];
  return read(before) !== shown && read(later) === shown ? later : before;
}
