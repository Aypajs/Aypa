import { AypaError } from "../errors.js";
import type { RawRecurrenceRule } from "../types/index.js";

/** How often an event repeats. */
export type EventRepeat = "daily" | "weekdays" | "weekends" | "weekly" | "everyTwoWeeks" | "monthly" | "yearly";

const YEARLY = 0;
const MONTHLY = 1;
const WEEKLY = 2;
const DAILY = 3;

/** The day comes from the first date, so nobody has to say it twice. Discord counts days in UTC. */
export function repeatRule(repeats: EventRepeat, startsAt: Date): RawRecurrenceRule {
  // Discord's weeks start on Monday.
  const weekday = (startsAt.getUTCDay() + 6) % 7;
  const day = startsAt.getUTCDate();
  const start = startsAt.toISOString();
  const onDays = (days: number[], name: string): RawRecurrenceRule => {
    if (!days.includes(weekday)) throw new AypaError(`An event that repeats on ${name} has to start on one. Discord counts the days in UTC, and this one starts at ${start}`);
    return { start, frequency: DAILY, interval: 1, by_weekday: days };
  };
  switch (repeats) {
    case "daily":
      return { start, frequency: DAILY, interval: 1 };
    case "weekdays":
      return onDays([0, 1, 2, 3, 4], "weekdays");
    case "weekends":
      return onDays([5, 6], "weekends");
    case "weekly":
      return { start, frequency: WEEKLY, interval: 1, by_weekday: [weekday] };
    case "everyTwoWeeks":
      return { start, frequency: WEEKLY, interval: 2, by_weekday: [weekday] };
    case "monthly":
      return { start, frequency: MONTHLY, interval: 1, by_n_weekday: [{ n: Math.ceil(day / 7), day: weekday }] };
    case "yearly":
      return { start, frequency: YEARLY, interval: 1, by_month: [startsAt.getUTCMonth() + 1], by_month_day: [day] };
    default:
      throw new AypaError(`An event cannot repeat "${repeats as string}". Use "daily", "weekdays", "weekends", "weekly", "everyTwoWeeks", "monthly" or "yearly"`);
  }
}

/** The rule of an event that starts at another time. Undefined if it does not repeat. */
export function movedRule(rule: RawRecurrenceRule | null | undefined, startsAt: Date): RawRecurrenceRule | undefined {
  if (!rule) return undefined;
  // Discord also has other days than those of "weekdays" and "weekends", and moving an event keeps them.
  if (rule.frequency === DAILY && rule.by_weekday) return { start: startsAt.toISOString(), frequency: DAILY, interval: 1, by_weekday: rule.by_weekday };
  return repeatRule(readRepeat(rule), startsAt);
}

/** People can also choose other pairs of days in Discord, which count as the closest name. */
export function readRepeat({ frequency, interval, by_weekday: days }: RawRecurrenceRule): EventRepeat {
  if (frequency === YEARLY) return "yearly";
  if (frequency === MONTHLY) return "monthly";
  if (frequency === WEEKLY) return interval === 2 ? "everyTwoWeeks" : "weekly";
  if (!days?.length) return "daily";
  return days.length === 2 ? "weekends" : "weekdays";
}
