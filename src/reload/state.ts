import type { Tracker } from "./tracker.js";

/** What reloading needs. The tracker is only there if the bot was started with "aypa/reload". */
export const reloading: {
  tracker?: Tracker;
  /** Why there is no tracker although "aypa/reload" was used. */
  problem?: string;
  /** Set by `startProcesses()`, because the bot itself runs in other processes. */
  onlyRestarts?: boolean;
} = {};
