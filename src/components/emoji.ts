import type { RawComponentEmoji } from "../types/index.js";

export function emojiBody(emoji: string | undefined): RawComponentEmoji | undefined {
  if (!emoji) return undefined;
  const [, animated, name, id] = /^<?(a:)?:?(\w+):(\d+)>?$/.exec(emoji) ?? [];
  return id ? { id, name, animated: animated !== undefined } : { name: emoji };
}
