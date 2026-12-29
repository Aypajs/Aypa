import { segment } from "../rest/route.js";
import type { RawComponentEmoji } from "../types/index.js";

export function emojiBody(emoji: string | undefined): RawComponentEmoji | undefined {
  if (!emoji) return undefined;
  const [, animated, name, id] = /^<?(a:)?:?(\w+):(\d+)>?$/.exec(emoji) ?? [];
  return id ? { id, name, animated: animated !== undefined } : { name: emoji };
}

/** The format `react()` takes. Discord only looks at the ID of custom emoji, and sends no name for deleted ones. */
export function emojiName({ id, name }: { id?: string | null; name?: string | null }): string {
  return id ? `${name ?? "_"}:${id}` : name!;
}

/** Whether two texts stand for the same emoji. Only the ID counts for custom ones, and some emojis have an invisible sign at the end. */
export function sameEmoji(a: string, b: string): boolean {
  const [one, other] = [a, b].map((emoji) => emojiBody(emoji)?.id ?? emoji.replaceAll("\uFE0F", ""));
  return one === other;
}

/** An emoji as a path segment for reactions. Also accepts the form used in messages, "<:name:id>". */
export function emojiSegment(emoji: string): string {
  return segment(/^<a?:(\w+:\d+)>$/.exec(emoji)?.[1] ?? emoji);
}
