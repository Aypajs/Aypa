import type { Client } from "../client.js";
import { AypaError } from "../errors.js";
import type { RawEventDate, RawRecurrenceRule, RawScheduledEvent, RawUser } from "../types/index.js";
import { imageData } from "./image.js";
import { datesOf, type EventRepeat, isOnRule, movedRule, readRepeat, repeatRule, wholeSecond } from "./repeat.js";
import { createdAt, idAt } from "./snowflake.js";
import { User } from "./user.js";

const STATUSES = ["scheduled", "active", "completed", "canceled"] as const;
const IN_STAGE = 1;
const IN_VOICE = 2;
const ELSEWHERE = 3;

export interface EditScheduledEventOptions {
  /** The name of the event. */
  name?: string;
  /** The description of the event. */
  description?: string;
  /** When it starts. */
  startsAt?: Date;
  /** Required for events with a `location`. */
  endsAt?: Date;
  /** The voice or stage channel the event is in. */
  channelId?: string;
  /** Where the event is, if it is not in a channel: a place or a link. */
  location?: string;
  /** The cover: a PNG, JPEG, GIF or WebP image. */
  image?: Uint8Array;
  /**
   * How often it repeats. The day is that of `startsAt` in UTC: `"monthly"` means "every second Friday"
   * if it starts on the second Friday of a month. Null stops repeating.
   */
  repeats?: EventRepeat | null;
  /** Shown in the server's audit log. */
  reason?: string;
}

/** An event needs either a `channelId`, or a `location` and `endsAt`. */
export type ScheduledEventOptions = EditScheduledEventOptions & { name: string; startsAt: Date } & (
    | { channelId: string; location?: undefined }
    | { location: string; endsAt: Date; channelId?: undefined }
  );

export interface ChangeDateOptions {
  /** When it starts instead. */
  startsAt?: Date;
  /** When it ends instead. */
  endsAt?: Date;
}

/** One date of a repeating event that was moved or canceled. */
export class EventDate {
  readonly #client: Client;
  readonly #guildId: string;

  constructor(
    client: Client,
    guildId: string,
    /** The data exactly as Discord sent it. */
    readonly raw: RawEventDate,
  ) {
    this.#client = client;
    this.#guildId = guildId;
  }

  /** The ID of the change. */
  get id(): string {
    return this.raw.event_exception_id;
  }

  /** When it would start without the change. */
  get date(): Date {
    return createdAt(this.id);
  }

  /** When it starts instead. Null if that is as always. */
  get startsAt(): Date | null {
    return this.raw.scheduled_start_time ? new Date(this.raw.scheduled_start_time) : null;
  }

  /** When it ends instead. Null if that is as always. */
  get endsAt(): Date | null {
    return this.raw.scheduled_end_time ? new Date(this.raw.scheduled_end_time) : null;
  }

  /** Whether the event does not take place on this date. */
  get canceled(): boolean {
    return this.raw.is_canceled;
  }

  /** Makes the date like all others again. */
  async undo(): Promise<void> {
    await this.#client.rest.delete(`/guilds/${this.#guildId}/scheduled-events/${this.raw.event_id}/exceptions/${this.id}`);
  }
}

/** An event people can sign up for, as shown at the top of a server's channel list. */
export class ScheduledEvent {
  readonly #client: Client;

  constructor(
    client: Client,
    /** The data exactly as Discord sent it. */
    readonly raw: RawScheduledEvent,
  ) {
    this.#client = client;
  }

  /** The ID of the event. */
  get id(): string {
    return this.raw.id;
  }

  /** The ID of the server. */
  get guildId(): string {
    return this.raw.guild_id;
  }

  /** The name of the event. */
  get name(): string {
    return this.raw.name;
  }

  /** The description of the event. */
  get description(): string | null {
    return this.raw.description ?? null;
  }

  /** Whether it is still to come, live or over. */
  get status(): (typeof STATUSES)[number] {
    return STATUSES[this.raw.status - 1]!;
  }

  /** When it starts. */
  get startsAt(): Date {
    return new Date(this.raw.scheduled_start_time);
  }

  /** When it ends. */
  get endsAt(): Date | null {
    return this.raw.scheduled_end_time ? new Date(this.raw.scheduled_end_time) : null;
  }

  /** Null for events that are not in a channel. */
  get channelId(): string | null {
    return this.raw.channel_id;
  }

  /** Null for events in a channel. */
  get location(): string | null {
    return this.raw.entity_metadata?.location ?? null;
  }

  /** How often it repeats. Null if it does not. `raw.recurrence_rule` has the details. */
  get repeats(): EventRepeat | null {
    return this.raw.recurrence_rule ? readRepeat(this.raw.recurrence_rule) : null;
  }

  /** The dates of a repeating event that were moved or canceled. */
  get changedDates(): EventDate[] {
    return (this.raw.guild_scheduled_event_exceptions ?? []).map((raw) => new EventDate(this.#client, this.guildId, raw));
  }

  /** The ID of who made it. Null for some old events. */
  get creatorId(): string | null {
    return this.raw.creator_id ?? null;
  }

  /** How many people signed up. Null in events, because Discord leaves it out of those. */
  get userCount(): number | null {
    return this.raw.user_count ?? null;
  }

  /** Discord shows the event when this link is put in a message. */
  get url(): string {
    return `https://discord.com/events/${this.guildId}/${this.id}`;
  }

  /** Changes the event. Only what you name changes. */
  async edit(options: EditScheduledEventOptions): Promise<ScheduledEvent> {
    return this.#patch(await scheduledEventBody(this.#client, options, this), options.reason);
  }

  /** Starts the event now. */
  start(reason?: string): Promise<ScheduledEvent> {
    return this.#patch({ status: 2 }, reason);
  }

  /** Ends an event that has started, or cancels one that has not. */
  end(reason?: string): Promise<ScheduledEvent> {
    return this.#patch({ status: this.status === "active" ? 3 : 4 }, reason);
  }

  /** Deletes the event. */
  async delete(): Promise<void> {
    await this.#client.rest.delete(this.#path);
  }

  /** The next dates of a repeating event, as if none was moved or canceled. Without repeating, only the start. */
  nextDates(count = 5): Date[] {
    const rule = this.raw.recurrence_rule;
    if (rule) return datesOf(rule, Date.now(), count);
    return this.startsAt.getTime() > Date.now() && count > 0 ? [this.startsAt] : [];
  }

  /**
   * Moves one date of a repeating event, and leaves the others alone: `event.changeDate(event.nextDates()[1], { startsAt })`.
   * New in Discord, so it may still change.
   */
  async changeDate(date: Date, { startsAt, endsAt }: ChangeDateOptions): Promise<EventDate> {
    if (!startsAt && !endsAt) throw new AypaError("Say when the event is instead, with startsAt or endsAt. To leave the date out, use cancelDate()");
    return this.#exception(date, { scheduled_start_time: startsAt?.toISOString(), scheduled_end_time: endsAt?.toISOString() });
  }

  /** Leaves out one date of a repeating event: `event.cancelDate(event.nextDates()[0])`. New in Discord, so it may still change. */
  cancelDate(date: Date): Promise<EventDate> {
    return this.#exception(date, { is_canceled: true });
  }

  /**
   * How many people signed up right now. For a repeating event, also for a single date: `event.fetchUserCount(event.nextDates()[0])`.
   * For many events at once, use `userCount` after `guild.fetchScheduledEvents()`.
   */
  async fetchUserCount(date?: Date): Promise<number> {
    const id = date && this.#dateId(date);
    const counts = await this.#client.rest.get<{ guild_scheduled_event_count: number; guild_scheduled_event_exception_counts?: Record<string, number> }>(
      `${this.#path}/users/counts`,
      { query: { guild_scheduled_event_exception_ids: id } },
    );
    return id ? (counts.guild_scheduled_event_exception_counts?.[id] ?? 0) : counts.guild_scheduled_event_count;
  }

  /** The people who signed up, up to 100 at a time in order of user ID. With `date`, those for one date of a repeating event. */
  async fetchUsers({ date, ...query }: { limit?: number; after?: string; date?: Date } = {}): Promise<User[]> {
    const path = date ? `${this.#path}/${this.#dateId(date)}/users` : `${this.#path}/users`;
    const users = await this.#client.rest.get<{ user: RawUser }[]>(path, { query });
    return users.map(({ user }) => new User(user));
  }

  get #path(): string {
    return `/guilds/${this.guildId}/scheduled-events/${this.id}`;
  }

  /** Discord's ID for one date is the time when it starts. */
  #dateId(date: Date): string {
    this.#check(date);
    return idAt(wholeSecond(date));
  }

  #check(date: Date): void {
    const rule = this.raw.recurrence_rule;
    if (!rule) throw new AypaError("This event does not repeat, so it has no other dates");
    if (!isOnRule(rule, date)) throw new AypaError(`The event does not take place at ${Number.isNaN(date.getTime()) ? "an invalid date" : date.toISOString()}. Use one of event.nextDates()`);
  }

  async #exception(date: Date, body: object): Promise<EventDate> {
    this.#check(date);
    const raw = await this.#client.rest.post<RawEventDate>(`${this.#path}/exceptions`, { body: { original_scheduled_start_time: wholeSecond(date).toISOString(), ...body } });
    return new EventDate(this.#client, this.guildId, raw);
  }

  async #patch(body: object, reason?: string): Promise<ScheduledEvent> {
    return new ScheduledEvent(this.#client, await this.#client.rest.patch<RawScheduledEvent>(this.#path, { body, reason }));
  }
}

/** `current` is for events that already exist. */
export async function scheduledEventBody(client: Client, options: EditScheduledEventOptions, current?: ScheduledEvent): Promise<object> {
  const { channelId, location } = options;
  // An event that moves has to give up its old place, but a new one has none.
  const cleared = current ? null : undefined;
  if (channelId !== undefined && location !== undefined) {
    throw new AypaError("An event has either a channelId or a location, not both");
  }
  // Another start can be on another day, which the old rule would not fit.
  const { repeats } = options;
  const newStart = options.startsAt && wholeSecond(options.startsAt);
  const startsAt = newStart ?? current?.startsAt;
  let rule: RawRecurrenceRule | null | undefined;
  if (repeats === null) rule = null;
  else if (repeats && startsAt) rule = repeatRule(repeats, startsAt);
  else if (newStart) rule = movedRule(current?.raw.recurrence_rule, newStart);
  return {
    name: options.name,
    description: options.description,
    scheduled_start_time: newStart?.toISOString(),
    scheduled_end_time: options.endsAt?.toISOString(),
    image: options.image && imageData(options.image),
    recurrence_rule: rule,
    ...(location !== undefined && { entity_type: ELSEWHERE, channel_id: cleared, entity_metadata: { location } }),
    ...(channelId !== undefined && {
      entity_type: await isStage(client, channelId) ? IN_STAGE : IN_VOICE,
      channel_id: channelId,
      entity_metadata: cleared,
    }),
  };
}

/** Discord wants to know which kind of channel it is. */
async function isStage(client: Client, channelId: string): Promise<boolean> {
  return (client.channels.get(channelId) ?? (await client.fetchChannel(channelId))).type === "stage";
}
