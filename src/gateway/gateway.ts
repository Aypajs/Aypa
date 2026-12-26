import { AypaError, DiscordAPIError, GatewayError } from "../errors.js";
import type { Rest } from "../rest/rest.js";
import type { GatewayPacket } from "../types/index.js";
import { type IntentName, Intents } from "./intents.js";
import type { Presence } from "./status.js";

/** What `GET /gateway/bot` returns. */
interface GatewayInfo {
  url: string;
  session_start_limit: { remaining: number; reset_after: number };
}

/** Everything Discord sends over the connection. */
type ReceivedPacket =
  | GatewayPacket
  | { op: 1 | 7 | 11; s?: null }
  /** `d` tells whether the session can be resumed. */
  | { op: 9; s?: null; d: boolean }
  | { op: 10; s?: null; d: { heartbeat_interval: number } };

/** Close codes that reconnecting cannot fix. */
const FATAL: Record<number, string> = {
  4004: "Discord rejected the bot token",
  4010: "Invalid shard",
  4011: "The bot is in too many servers for a single connection; sharding is required",
  4012: "Invalid gateway version",
  4013: "Invalid intents",
  4014: "Privileged intents are not enabled for this bot",
};

/** Close codes after which the old session cannot be resumed. */
const SESSION_LOST = new Set([4003, 4007, 4009]);
const HANDSHAKE_TIMEOUT = 30_000;

/** Discord allows one identify per 5 seconds. */
const IDENTIFY_INTERVAL = 5_000;

/** Discord ignores status changes beyond 5 per 20 seconds. */
const PRESENCE_INTERVAL = 4_000;

/** Failed attempts before `connect()` gives up, or before a session is abandoned for a new one. */
const MAX_ATTEMPTS = 5;

export interface DisconnectInfo {
  /** WebSocket close code, or null when Aypa closed the connection itself. */
  code: number | null;
  reason: string;
  /** False when the client has stopped for good. */
  reconnecting: boolean;
}

export interface GatewayHandlers {
  dispatch(packet: GatewayPacket): void;
  disconnect(info: DisconnectInfo): void;
  error(error: Error): void;
}

/** Keeps a single gateway connection alive: heartbeats, resuming and reconnecting. */
export class Gateway {
  readonly #token: string;
  readonly #intents: number;
  readonly #rest: Rest;
  readonly #handlers: GatewayHandlers;
  #running = false;
  /** Changes on every connection attempt, so that stale async work can be ignored. */
  #attemptId = 0;
  #ws: WebSocket | undefined;
  #session: { id: string; url: string } | undefined;
  #seq: number | null = null;
  #acked = true;
  #failures = 0;
  #lastIdentify = -Infinity;
  /** Whether Discord accepts commands: after READY or RESUMED, until the connection drops. */
  #online = false;
  #presence: Presence | undefined;
  /** The presence this connection has already sent. */
  #sentPresence: Presence | undefined;
  #lastPresence = -Infinity;
  #presenceTimer: NodeJS.Timeout | undefined;
  #heartbeat: NodeJS.Timeout | undefined;
  #handshake: NodeJS.Timeout | undefined;
  #identify: NodeJS.Timeout | undefined;
  #reopen: NodeJS.Timeout | undefined;
  /** Settles the promise returned by connect(); undefined once settled. */
  #pending: { resolve(): void; reject(error: Error): void } | undefined;

  constructor(token: string, intents: number, rest: Rest, handlers: GatewayHandlers) {
    this.#token = token;
    this.#intents = intents;
    this.#rest = rest;
    this.#handlers = handlers;
  }

  connect(): Promise<void> {
    if (this.#running) return Promise.reject(new AypaError("The client is already connected or connecting"));
    this.#running = true;
    this.#failures = 0;
    return new Promise((resolve, reject) => {
      this.#pending = { resolve, reject };
      void this.#open();
    });
  }

  close(): void {
    this.#stop();
    this.#settle(new AypaError("The client was closed before it was ready"));
  }

  /** Kept for every later connection too, so it can be set at any time. */
  setPresence(presence: Presence): void {
    this.#presence = presence;
    this.#syncPresence();
  }

  /** Sends the latest presence if Discord does not have it yet, as soon as the rate limit allows. */
  #syncPresence(): void {
    if (!this.#online || this.#presenceTimer || this.#presence === this.#sentPresence) return;
    const wait = this.#lastPresence + PRESENCE_INTERVAL - performance.now();
    if (wait > 0) {
      this.#presenceTimer = setTimeout(() => {
        this.#presenceTimer = undefined;
        this.#syncPresence();
      }, wait);
      return;
    }
    this.#lastPresence = performance.now();
    this.#sentPresence = this.#presence;
    this.#send(3, this.#presence);
  }

  #settle(error?: Error): void {
    const pending = this.#pending;
    this.#pending = undefined;
    if (error) pending?.reject(error);
    else pending?.resolve();
  }

  /** Drops the socket and every timer that belongs to it. */
  #detach(code: number): void {
    this.#attemptId++;
    clearTimeout(this.#heartbeat);
    clearTimeout(this.#handshake);
    clearTimeout(this.#identify);
    clearTimeout(this.#reopen);
    clearTimeout(this.#presenceTimer);
    this.#presenceTimer = undefined;
    this.#sentPresence = undefined;
    this.#online = false;
    const ws = this.#ws;
    this.#ws = undefined;
    // Any code except 1000 and 1001 keeps the session resumable.
    ws?.close(code);
  }

  #stop(): void {
    this.#running = false;
    this.#session = undefined;
    this.#seq = null;
    this.#detach(1000);
  }

  /** Stops for good. */
  #fail(error: Error, code: number | null, reason: string): void {
    const connecting = this.#pending !== undefined;
    this.#stop();
    if (connecting) {
      this.#settle(error);
    } else {
      this.#handlers.disconnect({ code, reason, reconnecting: false });
      this.#handlers.error(error);
    }
  }

  #reconnect(code: number | null, reason: string, delay = this.#backoff()): void {
    if (this.#pending && this.#failures > MAX_ATTEMPTS) {
      this.#fail(new AypaError(`Could not connect to Discord: ${reason}`), code, reason);
      return;
    }
    // The resume address may be gone for good, so eventually start over.
    if (this.#failures > MAX_ATTEMPTS) this.#forget();
    const wasReady = this.#pending === undefined;
    this.#detach(4000);
    this.#reopen = setTimeout(() => void this.#open(), delay);
    if (wasReady) this.#handlers.disconnect({ code, reason, reconnecting: true });
  }

  /** 0.5-1s, doubling up to 30-60s; jitter keeps many bots from reconnecting in step. */
  #backoff(): number {
    return Math.min(1000 * 2 ** this.#failures++, 60_000) * (0.5 + Math.random() / 2);
  }

  /** No delay the first time, for reconnects that are expected to work straight away. */
  #immediately(): number {
    if (this.#failures > 0) return this.#backoff();
    this.#failures++;
    return 0;
  }

  async #open(): Promise<void> {
    const id = ++this.#attemptId;
    let url = this.#session?.url;
    if (!url) {
      try {
        const info = await this.#rest.get<GatewayInfo>("/gateway/bot");
        if (id !== this.#attemptId) return;
        const { remaining, reset_after } = info.session_start_limit;
        if (remaining < 1) {
          // Going over this limit makes Discord reset the bot's token.
          const reason = `Daily login limit reached; it resets in ${Math.ceil(reset_after / 60_000)} minutes`;
          if (this.#pending) this.#fail(new AypaError(reason), null, reason);
          else this.#reconnect(null, reason, reset_after);
          return;
        }
        url = info.url;
      } catch (error) {
        if (id !== this.#attemptId) return;
        if (error instanceof DiscordAPIError && error.status === 401) {
          this.#fail(new GatewayError(4004, FATAL[4004]!), 4004, FATAL[4004]!);
        } else if (this.#pending) {
          this.#fail(error as Error, null, (error as Error).message);
        } else {
          this.#reconnect(null, (error as Error).message);
        }
        return;
      }
    }

    const target = new URL(url);
    target.searchParams.set("v", "10");
    target.searchParams.set("encoding", "json");
    const ws = new WebSocket(target);
    this.#ws = ws;
    this.#acked = true;
    this.#handshake = setTimeout(() => this.#reconnect(null, "Discord did not respond in time"), HANDSHAKE_TIMEOUT);
    ws.onmessage = (event) => {
      if (ws === this.#ws) this.#receive(JSON.parse(event.data as string) as ReceivedPacket);
    };
    ws.onclose = (event) => {
      if (ws === this.#ws) this.#closed(event.code, event.reason);
    };
    // A close event always follows and is handled above.
    ws.onerror = () => {};
  }

  #closed(code: number, reason: string): void {
    const fatal = FATAL[code];
    if (fatal) {
      const names = (["guildMembers", "guildPresences", "messageContent"] satisfies IntentName[]).filter(
        (name) => this.#intents & Intents[name],
      );
      const hint = code === 4014 ? `. Turn on ${names.join(", ")} in the Discord developer portal` : "";
      this.#fail(new GatewayError(code, fatal + hint), code, reason || fatal);
      return;
    }
    if (SESSION_LOST.has(code)) this.#forget();
    this.#reconnect(code, reason || "Connection lost");
  }

  #forget(): void {
    this.#session = undefined;
    this.#seq = null;
  }

  #send(op: number, d: unknown): void {
    if (this.#ws?.readyState === WebSocket.OPEN) this.#ws.send(JSON.stringify({ op, d }));
  }

  #receive(packet: ReceivedPacket): void {
    if (packet.s !== null && packet.s !== undefined) this.#seq = packet.s;
    switch (packet.op) {
      case 0:
        this.#dispatch(packet);
        break;
      case 1:
        this.#send(1, this.#seq);
        break;
      case 7:
        this.#reconnect(null, "Discord asked for a reconnect", this.#immediately());
        break;
      case 9:
        if (!packet.d) this.#forget();
        this.#reconnect(null, "Session expired", Math.max(1000, this.#backoff()));
        break;
      case 10:
        this.#startHeartbeat(packet.d.heartbeat_interval);
        this.#login();
        break;
      case 11:
        this.#acked = true;
        break;
    }
  }

  #startHeartbeat(interval: number): void {
    clearTimeout(this.#heartbeat);
    const beat = () => {
      if (!this.#acked) {
        this.#reconnect(null, "Discord stopped answering heartbeats", this.#immediately());
        return;
      }
      this.#acked = false;
      this.#send(1, this.#seq);
      this.#heartbeat = setTimeout(beat, interval);
    };
    this.#heartbeat = setTimeout(beat, interval * Math.random());
  }

  #login(): void {
    if (this.#session) {
      this.#send(6, { token: this.#token, session_id: this.#session.id, seq: this.#seq });
      return;
    }
    const identify = () => {
      this.#lastIdentify = performance.now();
      this.#sentPresence = this.#presence;
      this.#send(2, {
        token: this.#token,
        intents: this.#intents,
        properties: { os: process.platform, browser: "aypa", device: "aypa" },
        presence: this.#presence,
      });
    };
    const wait = this.#lastIdentify + IDENTIFY_INTERVAL - performance.now();
    if (wait > 0) this.#identify = setTimeout(identify, wait);
    else identify();
  }

  #dispatch(packet: GatewayPacket): void {
    if (packet.t === "READY" || packet.t === "RESUMED") {
      clearTimeout(this.#handshake);
      this.#failures = 0;
      this.#online = true;
      this.#syncPresence();
      if (packet.t === "READY") {
        this.#session = { id: packet.d.session_id, url: packet.d.resume_gateway_url };
      }
    }
    this.#handlers.dispatch(packet);
    if (packet.t === "READY") this.#settle();
  }
}
