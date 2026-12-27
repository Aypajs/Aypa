import type { Client } from "./client.js";

/** Something that adds features to a client. See `client.use()`. */
export interface Plugin<T = void> {
  /** Has to be different from those of other plugins. */
  name: string;
  /** Runs once, right away. What it returns is what `client.use()` returns. */
  setup(client: Client): T;
  /** Runs when the client is closed. */
  close?(): void;
}
