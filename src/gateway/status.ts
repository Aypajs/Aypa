import { AypaError } from "../errors.js";

export const ACTIVITY_TYPES = { playing: 0, streaming: 1, listening: 2, watching: 3, custom: 4, competing: 5 } as const;

export interface StatusOptions {
  /** The colored dot. "dnd" is do not disturb. Default: "online". */
  status?: "online" | "idle" | "dnd" | "invisible";
  /** The text under the bot's name. Leave it out to show none. */
  text?: string;
  /** The word before the text, such as "Watching". "custom" shows only the text. Default: "custom". */
  type?: keyof typeof ACTIVITY_TYPES;
  /** A Twitch or YouTube link. Only for "streaming", which requires it. */
  url?: string;
}

/** A status in the format Discord expects. */
export interface Presence {
  since: null;
  afk: false;
  status: string;
  /** What the person is doing, such as a game they play. */
  activities: { type: number; name: string; state?: string; url?: string }[];
}

export function presenceBody({ status = "online", text, type = "custom", url }: StatusOptions): Presence {
  if (!Object.hasOwn(ACTIVITY_TYPES, type)) throw new AypaError(`Unknown status type "${type}"`);
  if ((type === "streaming") !== (url !== undefined)) throw new AypaError('A status needs a url if its type is "streaming", and only then');
  // Discord shows `state` for custom statuses, but still requires a name.
  const activity = type === "custom" ? { type: 4, name: "Custom Status", state: text } : { type: ACTIVITY_TYPES[type], name: text ?? "", url };
  return { since: null, afk: false, status, activities: text ? [activity] : [] };
}
