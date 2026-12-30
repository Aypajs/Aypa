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

/** Makes text thick. */
export function bold(text: string): string {
  return `**${text}**`;
}

/** Makes text slanted. */
export function italic(text: string): string {
  return `_${text}_`;
}

/** Puts a line below text. */
export function underline(text: string): string {
  return `__${text}__`;
}

/** Puts a line through text. */
export function strikethrough(text: string): string {
  return `~~${text}~~`;
}

/** Hides text until someone clicks on it. */
export function spoiler(text: string): string {
  return `||${text}||`;
}

/** Puts a bar next to text, on every line. */
export function quote(text: string): string {
  return text.replace(/^/gm, "> ");
}

/** Shows text exactly as it is, in the middle of a sentence. */
export function code(text: string): string {
  // Two of these signs end the code, unless something invisible is between them.
  return text.includes("`") ? `\`\` ${text.replace(/`(?=`)/g, "`\u200B")} \`\`` : `\`${text}\``;
}

/** Shows text exactly as it is, in its own box. With a language such as "js", Discord colors it. */
export function codeBlock(text: string, language = ""): string {
  return `\`\`\`${language}\n${text.replace(/`(?=`)/g, "`\u200B")}\n\`\`\``;
}

/** Shows text that opens an address when people click on it. */
export function link(text: string, url: string): string {
  return `[${text}](${url.replace(/[()\s]/g, (sign) => (sign === "(" ? "%28" : sign === ")" ? "%29" : encodeURIComponent(sign)))})`;
}

/** Links, which stay as they are, then the signs that change how text looks, and those that only do so at the start of a line. */
const SIGNS = /https?:\/\/[^\s<>[\]()*|`~\\]+|[\\*_~`|[\]<>]|(?<=^[^\S\n]*)[-+#](?=[\s#])|(?<=^[^\S\n]*\d+)\.(?=\s)/gm;

/**
 * Makes text from people safe to put in a message: it looks exactly as they wrote it, and cannot make anything bold, hide
 * it or show a wrong link. Does not decide who gets a notification: that is what `allowedMentions` is for.
 */
export function escapeText(text: string): string {
  return text.replace(SIGNS, (sign) => (sign.startsWith("http") ? sign : `\\${sign}`));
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
