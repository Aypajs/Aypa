import { ACTIVITY_TYPES } from "../gateway/status.js";
import type { RawActivity, RawPresence } from "../types/index.js";

/** Whether someone is online. */
export type OnlineStatus = "online" | "idle" | "dnd" | "offline";

/** What someone is doing, such as playing a game or listening to music. */
export interface Activity {
  /** Null if Aypa does not know this type yet. */
  type: keyof typeof ACTIVITY_TYPES | null;
  /** The game, app or service. */
  name: string;
  /** The first line below the name, such as a song. */
  details: string | null;
  /** The second line, such as an artist. For "custom", the text of the status. */
  state: string | null;
  /** For "streaming". */
  url: string | null;
  /** When it started. Null if Discord does not say. */
  startedAt: Date | null;
  /** When it ends. Null if Discord does not say. */
  endsAt: Date | null;
}

/** Whether a member is online, and what they are doing. */
export class Presence {
  constructor(
    /** The ID of the server. */
    readonly guildId: string,
    /** The data exactly as Discord sent it. */
    readonly raw: Omit<RawPresence, "guild_id">,
  ) {}

  /** The ID of the user. */
  get userId(): string {
    return this.raw.user.id;
  }

  /** "dnd" is do not disturb. People who are invisible count as "offline". */
  get status(): OnlineStatus {
    return (this.raw.status as OnlineStatus | undefined) ?? "offline";
  }

  /** Where they are online, for example `{ mobile: "online" }`. */
  get devices(): { [device in "desktop" | "mobile" | "web"]?: OnlineStatus } {
    return (this.raw.client_status ?? {}) as { [device in "desktop" | "mobile" | "web"]?: OnlineStatus };
  }

  /** What the person is doing, such as a game they play. */
  get activities(): Activity[] {
    return (this.raw.activities ?? []).map(readActivity);
  }
}

function readActivity(raw: RawActivity): Activity {
  const types = Object.keys(ACTIVITY_TYPES) as (keyof typeof ACTIVITY_TYPES)[];
  return {
    type: types.find((name) => ACTIVITY_TYPES[name] === raw.type) ?? null,
    name: raw.name,
    details: raw.details ?? null,
    state: raw.state ?? null,
    url: raw.url ?? null,
    startedAt: raw.timestamps?.start ? new Date(raw.timestamps.start) : null,
    endsAt: raw.timestamps?.end ? new Date(raw.timestamps.end) : null,
  };
}
