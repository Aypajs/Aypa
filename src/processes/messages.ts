/** What a process of the bot tells the one that started it. */
export type FromProcess =
  /** Asks which connections to open. `recommended` is what Discord says. */
  | { type: "plan"; shards: number | "auto"; recommended: number; concurrency: number; remaining: number; resetAfter: number }
  | { type: "ready" }
  /** It could not log in. With `final`, trying again cannot help. */
  | { type: "failed"; message: string; final: boolean }
  | { type: "login"; shard: number }
  | { type: "leaveQueue"; shard: number }
  /** Wants to send a request to Discord. */
  | { type: "request" }
  | { type: "blocked"; ms: number }
  | { type: "ask"; id: number; name: string; data: unknown; guildId: string | undefined; seconds: number }
  | { type: "answer"; id: number; value: unknown }
  | { type: "noAnswer"; id: number; message: string }
  | { type: "restart" };

/** What a process of the bot is told. */
export type ToProcess =
  | ({ type: "connections" } & Assignment)
  | { type: "login"; shard: number }
  | { type: "request" }
  | { type: "blocked"; ms: number }
  | { type: "question"; id: number; name: string; data: unknown }
  | { type: "answers"; id: number; values: unknown[] }
  | { type: "noAnswers"; id: number; message: string }
  | { type: "stop" };

/** The connections of one process. */
export interface Assignment {
  total: number;
  ids: readonly number[];
  /** How many processes there are. */
  count: number;
}

/** Tells a process which one it is. */
export const PROCESS_ID = "AYPA_PROCESS";

/** How long a process may take to clean up before it is ended, in milliseconds. */
export const STOP_TIMEOUT = 10_000;

/** Keeps Aypa's messages apart from the bot's own ones. */
export interface Envelope<T> {
  aypa: T;
}

/** What Aypa sent, or undefined for anything else. */
export function open<T>(message: unknown): T | undefined {
  return typeof message === "object" && message !== null ? (message as Partial<Envelope<T>>).aypa : undefined;
}
