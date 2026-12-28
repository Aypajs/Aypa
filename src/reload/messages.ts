/** Tells a bot that `aypa dev` started it. */
export const DEV = "AYPA_DEV";

/** What `aypa dev` tells the bot. */
export type ToBot = { type: "changed"; files: string[] } | { type: "stop" };

/** What the bot answers after files have changed. */
export type FromBot =
  | { type: "reloaded"; files: string[]; restart: string[]; syncError?: string | undefined }
  | { type: "notReloaded"; message: string };
