/** What Discord found in an image or video. */
export type MediaWarning = "explicit" | "gore" | "selfHarm";

const WARNINGS: Record<MediaWarning, number> = { explicit: 1 << 4, gore: 1 << 6, selfHarm: 1 << 7 };

/**
 * What Discord's own scan found in an attachment or embed, such as a file from a form. Empty if it
 * found nothing, or has not looked yet.
 */
export function mediaWarnings({ flags = 0 }: { flags?: number }): MediaWarning[] {
  return (Object.keys(WARNINGS) as MediaWarning[]).filter((name) => flags & WARNINGS[name]);
}
