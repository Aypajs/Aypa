import { AypaError } from "../errors.js";
import type { RawRecurrenceRule } from "../types/index.js";

/** How often an event repeats. */
export type EventRepeat = "daily" | "weekdays" | "weekends" | "weekly" | "everyTwoWeeks" | "monthly" | "yearly";

const DAY = 86_400_000;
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

/** Discord leaves fractions of a second out of repeating dates, and takes the next date for a time that has them. */
export function wholeSecond(date: Date): Date {
  return new Date(Math.floor(date.getTime() / 1000) * 1000);
}

/** Whether an event with this rule takes place at this time, unless that date was changed. */
export function isOnRule(rule: RawRecurrenceRule, date: Date): boolean {
  const start = wholeSecond(new Date(rule.start));
  const days = (wholeSecond(date).getTime() - start.getTime()) / DAY;
  if (!Number.isInteger(days) || days < 0 || (rule.end && date > new Date(rule.end))) return false;
  // Discord's weeks start on Monday.
  const weekday = (date.getUTCDay() + 6) % 7;
  switch (rule.frequency) {
    case YEARLY:
      return date.getUTCMonth() === start.getUTCMonth() && date.getUTCDate() === start.getUTCDate();
    case MONTHLY:
      return (rule.by_n_weekday ?? []).some(({ n, day }) => day === weekday && n === Math.ceil(date.getUTCDate() / 7));
    case WEEKLY:
      return days % (7 * rule.interval) === 0;
    default:
      return !rule.by_weekday?.length || rule.by_weekday.includes(weekday);
  }
}

/** The next dates of a rule, from a time on. */
export function datesOf(rule: RawRecurrenceRule, from: number, count: number): Date[] {
  const start = wholeSecond(new Date(rule.start)).getTime();
  const dates: Date[] = [];
  // Leap days are the furthest apart, with up to 8 years between them.
  for (let days = Math.max(0, Math.ceil((from - start) / DAY)), tries = 0; dates.length < count && tries < 3000; days++, tries++) {
    const date = new Date(start + days * DAY);
    if (!isOnRule(rule, date)) continue;
    dates.push(date);
    tries = 0;
  }
  return dates;
}

/** People can also choose other pairs of days in Discord, which count as the closest name. */
export function readRepeat({ frequency, interval, by_weekday: days }: RawRecurrenceRule): EventRepeat {
  if (frequency === YEARLY) return "yearly";
  if (frequency === MONTHLY) return "monthly";
  if (frequency === WEEKLY) return interval === 2 ? "everyTwoWeeks" : "weekly";
  if (!days?.length) return "daily";
  return days.length === 2 ? "weekends" : "weekdays";
}
