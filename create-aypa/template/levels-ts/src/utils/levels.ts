import { storage } from "aypa/storage";

/** Saved in the data folder, for each member of each server: levels.get([guildId, userId]) */
export const levels = storage("levels", { points: 0, lastAt: 0 });

/** Level 1 needs 100 points, level 2 needs 400, level 3 needs 900 and so on. */
export function levelOf(points: number): number {
  return Math.floor(Math.sqrt(points / 100));
}
