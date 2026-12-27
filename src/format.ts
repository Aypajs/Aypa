import { AypaError } from "./errors.js";

/** Discord's letters for how to show a time. */
const TIME_STYLES = {
  time: "t",
  timeWithSeconds: "T",
  date: "d",
  longDate: "D",
  dateTime: "s",
  dateTimeWithSeconds: "S",
  longDateTime: "f",
  fullDateTime: "F",
  relative: "R",
} as const;

/**
 * For the 20th of April 2021 at 16:20: "time" 16:20, "timeWithSeconds" 16:20:30, "date" 20/04/2021,
 * "longDate" April 20, 2021, "dateTime" 20/04/2021, 16:20, "dateTimeWithSeconds" 20/04/2021, 16:20:30,
 * "longDateTime" April 20, 2021 at 16:20, "fullDateTime" the same with the weekday, "relative" 4 years ago.
 */
export type TimeStyle = keyof typeof TIME_STYLES;

/**
 * Shows a time in a message. Everyone sees it in their own language and time zone, and "relative" ones
 * such as "in 5 minutes" keep counting. Takes a date, or milliseconds like `Date.now()`.
 */
export function time(date: Date | number, style: TimeStyle = "longDateTime"): string {
  const seconds = Math.floor(Number(date) / 1000);
  if (!Number.isFinite(seconds)) throw new AypaError("time() needs a valid date");
  if (!Object.hasOwn(TIME_STYLES, style)) {
    throw new AypaError(`Unknown time style "${style}". Use one of: ${Object.keys(TIME_STYLES).join(", ")}`);
  }
  return `<t:${seconds}:${TIME_STYLES[style]}>`;
}

const SIZES = [16, 32, 64, 128, 256, 512, 1024, 2048, 4096] as const;

export interface ImageOptions {
  /** The longest side, in pixels. */
  size?: (typeof SIZES)[number];
  /** Discord's own default is "png", or "gif" if the picture is animated. Animated pictures stay animated as "webp". */
  format?: "png" | "jpg" | "webp";
}

/**
 * Changes the size or format of a picture from Discord: `imageURL(user.avatarURL, { size: 512 })`.
 * Works for avatars, banners, server icons and emojis. Null stays null.
 */
export function imageURL<T extends string | null>(url: T, { size, format }: ImageOptions): T {
  if (url === null) return url;
  if (size !== undefined && !SIZES.includes(size)) throw new AypaError(`An image size has to be one of ${SIZES.join(", ")}, got ${size}`);
  const target = new URL(url);
  const animated = target.pathname.endsWith(".gif");
  // Discord only has default avatars as PNG.
  if (format && !target.pathname.startsWith("/embed/avatars/")) {
    target.pathname = target.pathname.replace(/\.\w+$/, `.${format}`);
    if (animated && format === "webp") target.searchParams.set("animated", "true");
  }
  if (size) target.searchParams.set("size", String(size));
  return target.href as T;
}
