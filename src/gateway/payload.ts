import { AypaError } from "../errors.js";
import type { Presence } from "./status.js";

/** What Discord accepts over the connection, by its number ("op"). */
export interface GatewayRequests {
  /** Changes the bot's status, only for the servers of this connection. */
  3: { since: number | null; activities: Presence["activities"]; status: "online" | "idle" | "dnd" | "invisible" | "offline"; afk: boolean };
  /** Joins, moves or leaves a voice channel. */
  4: { guild_id: string; channel_id: string | null; self_mute: boolean; self_deaf: boolean };
  /** Asks for members. Discord answers with `GUILD_MEMBERS_CHUNK`. */
  8: { guild_id: string; presences?: boolean; nonce?: string } & ({ query: string; limit: number } | { user_ids: string | readonly string[]; limit?: number });
  /** Asks for the sounds of servers. Discord answers with `SOUNDBOARD_SOUNDS` for each. */
  31: { guild_ids: readonly string[] };
  /** Asks for the status and start time of voice channels. Discord answers with `CHANNEL_INFO`. */
  43: { guild_id: string; fields: readonly ("status" | "voice_start_time")[] };
}

/** What `guild.shard.send()` takes, as Discord describes it. New kinds that Aypa does not know yet work too. */
export interface GatewayPayload<Op extends number = number> {
  /** Discord's number for what this is. */
  op: Op;
  /** The data that belongs to it. */
  d: Op extends keyof GatewayRequests ? GatewayRequests[Op] : unknown;
}

export const UPDATE_PRESENCE = 3;

/** Logging in, resuming and heartbeats, which Aypa does, and what only Discord sends. */
const NOT_ALLOWED = new Set([0, 1, 2, 6, 7, 9, 10, 11]);
const MAX_BYTES = 4096;

/** Discord closes the connection for each of these, which would affect all of its servers. */
export function checkPayload({ op, d }: GatewayPayload): void {
  if (!Number.isInteger(op) || op < 0 || d === undefined) throw new AypaError("A payload needs Discord's number and data: { op: 43, d: { … } }");
  if (NOT_ALLOWED.has(op)) throw new AypaError(`Bots cannot send op ${op}. Aypa logs in and keeps the connection alive by itself`);
  const bytes = Buffer.byteLength(JSON.stringify({ op, d }));
  if (bytes > MAX_BYTES) throw new AypaError(`Discord takes up to ${MAX_BYTES} bytes at once, got ${bytes}. Split it into several payloads`);
}
