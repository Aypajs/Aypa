import { AypaError, GatewayError } from "../errors.js";
import type { GatewayPacket } from "../types/index.js";
import { Inflater } from "./inflater.js";
import { type IntentName, Intents } from "./intents.js";
import { REQUEST_MEMBERS } from "./members.js";
import { loginLimitError, type Logins } from "./logins.js";
import type { Shard } from "./shards.js";
import type { Presence } from "./status.js";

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
  4010: "Discord rejected the `shards` option",
  4011: "The bot is in too many servers for this many connections. Restart it, or raise the `shards` option if you set it",
  4012: "Invalid gateway version",
  4013: "Invalid intents",
  4014: "Privileged intents are not enabled for this bot",
};

/** Close codes after which the old session cannot be resumed. */
const SESSION_LOST = new Set([4003, 4007, 4009]);
const HANDSHAKE_TIMEOUT = 30_000;

/** Discord ignores status changes beyond 5 per 20 seconds. */
const PRESENCE_INTERVAL = 4_000;

/**
 * Discord cuts off connections that send more than 120 times per minute, and blocks bots that keep doing
 * it. The rest is for heartbeats and status changes.
 */
const MAX_REQUESTS = 100;
/** Loading members leaves some of them, so that joining a voice channel never has to wait. */
const MAX_MEMBER_REQUESTS = 80;
const REQUEST_WINDOW = 60_000;

interface GatewayRequest {
  op: number;
  d: unknown;
  /** With whether it was sent, or lost together with the connection. */
  resolve(sent: boolean): void;
}

/** Failed attempts before `connect()` gives up, or before a session is abandoned for a new one. */
const MAX_ATTEMPTS = 5;

/** Why a connection ended. */
export interface DisconnectInfo {
  /** WebSocket close code, or null when Aypa closed the connection itself. */
  code: number | null;
  /** What Discord or the network said. */
  reason: string;
  /** False when the client has stopped for good. */
  reconnecting: boolean;
  /** Which connection it was, counting from 0. Always 0 for bots with one connection. */
  shard: number;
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
  readonly #shard: Shard;
  readonly #logins: Logins;
  readonly #handlers: GatewayHandlers;
  readonly #compress: boolean;
  #running = false;
  /** Changes on every connection attempt, so that stale async work can be ignored. */
  #attemptId = 0;
  #ws: WebSocket | undefined;
  /** Unpacks what the socket receives. Only with compression. */
  #inflater: Inflater | undefined;
  #session: { id: string; url: string } | undefined;
  #seq: number | null = null;
  #acked = true;
  #beatAt = 0;
  #latency: number | undefined;
  #failures = 0;
  /** Whether Discord accepts commands: after READY or RESUMED, until the connection drops. */
  #online = false;
  #presence: Presence | undefined;
  /** The presence this connection has already sent. */
  #sentPresence: Presence | undefined;
  #lastPresence = -Infinity;
  #presenceTimer: NodeJS.Timeout | undefined;
  /** Requests that wait for Discord's limit. */
  #requests: GatewayRequest[] = [];
  /** When this connection sent its requests of the last minute. */
  #requestTimes: number[] = [];
  #requestTimer: NodeJS.Timeout | undefined;
  #heartbeat: NodeJS.Timeout | undefined;
  /** Sends a heartbeat now, and the next one an interval later. */
  #beat: (() => void) | undefined;
  #handshake: NodeJS.Timeout | undefined;
  /** Leaves the login queue. */
  #leaveQueue: (() => void) | undefined;
  #reopen: NodeJS.Timeout | undefined;
  /** Settles the promise returned by connect(); undefined once settled. */
  #pending: { resolve(): void; reject(error: Error): void } | undefined;

  constructor(token: string, intents: number, shard: Shard, logins: Logins, compress: boolean, handlers: GatewayHandlers) {
    this.#token = token;
    this.#intents = intents;
    this.#shard = shard;
    this.#logins = logins;
    this.#compress = compress;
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

  /**
   * Asks Discord for something, as soon as the rate limit allows. Fails while there is no connection.
   * Resolves with false if the connection is lost before it was sent.
   */
  request(op: number, d: unknown): Promise<boolean> {
    if (!this.#online) throw new AypaError("The bot is not connected to Discord right now");
    return new Promise((resolve) => {
      const request = { op, d, resolve };
      const members = op === REQUEST_MEMBERS ? -1 : this.#requests.findIndex((waiting) => waiting.op === REQUEST_MEMBERS);
      // Everything else goes before loading members, which can be a long line.
      if (members < 0) this.#requests.push(request);
      else this.#requests.splice(members, 0, request);
      this.#sendRequests();
    });
  }

  #sendRequests(): void {
    clearTimeout(this.#requestTimer);
    const now = performance.now();
    this.#requestTimes = this.#requestTimes.filter((time) => time > now - REQUEST_WINDOW);
    for (let next = this.#requests[0]; next; next = this.#requests[0]) {
      const max = next.op === REQUEST_MEMBERS ? MAX_MEMBER_REQUESTS : MAX_REQUESTS;
      if (this.#requestTimes.length >= max) {
        // When enough of them are older than a minute.
        const free = this.#requestTimes[this.#requestTimes.length - max]! + REQUEST_WINDOW;
        this.#requestTimer = setTimeout(() => this.#sendRequests(), free - now + 1);
        return;
      }
      this.#requests.shift();
      this.#requestTimes.push(now);
      this.#send(next.op, next.d);
      next.resolve(true);
    }
  }

  get shard(): Shard {
    return this.#shard;
  }

  get state(): "connecting" | "ready" | "reconnecting" {
    if (this.#online) return "ready";
    return this.#pending ? "connecting" : "reconnecting";
  }

  /** Milliseconds until Discord answered the last heartbeat. */
  get latency(): number | undefined {
    return this.#latency;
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
    this.#leaveQueue?.();
    this.#leaveQueue = undefined;
    clearTimeout(this.#reopen);
    clearTimeout(this.#presenceTimer);
    this.#presenceTimer = undefined;
    this.#sentPresence = undefined;
    clearTimeout(this.#requestTimer);
    this.#requestTimes = [];
    for (const { resolve } of this.#requests.splice(0)) resolve(false);
    this.#online = false;
    this.#latency = undefined;
    const ws = this.#ws;
    this.#ws = undefined;
    this.#inflater?.close();
    this.#inflater = undefined;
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
      this.#handlers.disconnect({ code, reason, reconnecting: false, shard: this.#shard.id });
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
    if (wasReady) this.#handlers.disconnect({ code, reason, reconnecting: true, shard: this.#shard.id });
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
        const info = await this.#logins.info();
        if (id !== this.#attemptId) return;
        const { remaining, reset_after } = info.session_start_limit;
        if (remaining < 1) {
          const error = loginLimitError(reset_after);
          if (this.#pending) this.#fail(error, null, error.message);
          else this.#reconnect(null, error.message, reset_after);
          return;
        }
        url = info.url;
      } catch (cause) {
        if (id !== this.#attemptId) return;
        const error = cause as Error;
        if (error instanceof GatewayError) this.#fail(error, error.code, error.message);
        else if (this.#pending) this.#fail(error, null, error.message);
        else this.#reconnect(null, error.message);
        return;
      }
    }

    const target = new URL(url);
    target.searchParams.set("v", "10");
    target.searchParams.set("encoding", "json");
    if (this.#compress) target.searchParams.set("compress", "zlib-stream");
    const ws = new WebSocket(target);
    this.#ws = ws;
    this.#acked = true;
    this.#expectAnswer();
    // Packets of an old connection are left out. Discord sends them again when the session is resumed.
    const read = (text: string) => {
      if (ws === this.#ws) this.#receive(JSON.parse(text) as ReceivedPacket);
    };
    if (this.#compress) {
      const inflater = new Inflater(read, () => {
        if (ws === this.#ws) this.#reconnect(null, "Discord sent data that could not be unpacked");
      });
      this.#inflater = inflater;
      ws.binaryType = "arraybuffer";
      ws.onmessage = (event) => {
        if (ws === this.#ws) inflater.write(event.data as ArrayBuffer);
      };
    } else {
      ws.onmessage = (event) => read(event.data as string);
    }
    ws.onclose = (event) => {
      if (ws === this.#ws) this.#closed(event.code, event.reason);
    };
    // A close event always follows and is handled above.
    ws.onerror = () => {};
  }

  /** Reconnects if Discord does not finish the login in time. */
  #expectAnswer(): void {
    clearTimeout(this.#handshake);
    this.#handshake = setTimeout(() => this.#reconnect(null, "Discord did not respond in time"), HANDSHAKE_TIMEOUT);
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
        // Discord may also ask for heartbeats, whose answers say nothing about the last one.
        if (!this.#acked) this.#latency = Math.round(performance.now() - this.#beatAt);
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
      this.#beatAt = performance.now();
      this.#send(1, this.#seq);
      clearTimeout(this.#heartbeat);
      this.#heartbeat = setTimeout(beat, interval);
    };
    this.#beat = beat;
    this.#heartbeat = setTimeout(beat, interval * Math.random());
  }

  #login(): void {
    if (this.#session) {
      this.#send(6, { token: this.#token, session_id: this.#session.id, seq: this.#seq });
      return;
    }
    const identify = () => {
      this.#expectAnswer();
      this.#sentPresence = this.#presence;
      this.#send(2, {
        token: this.#token,
        intents: this.#intents,
        properties: { os: process.platform, browser: "aypa", device: "aypa" },
        presence: this.#presence,
        shard: this.#shard.total > 1 ? [this.#shard.id, this.#shard.total] : undefined,
      });
    };
    // Many connections may be in line, which is not Discord's fault.
    clearTimeout(this.#handshake);
    this.#leaveQueue = this.#logins.queue(this.#shard.id, identify);
  }

  #dispatch(packet: GatewayPacket): void {
    if (packet.t === "READY" || packet.t === "RESUMED") {
      clearTimeout(this.#handshake);
      this.#failures = 0;
      this.#online = true;
      this.#syncPresence();
      // Measures the latency right away, instead of up to 41 seconds later.
      if (this.#acked) this.#beat?.();
      if (packet.t === "READY") {
        this.#session = { id: packet.d.session_id, url: packet.d.resume_gateway_url };
      }
    }
    this.#handlers.dispatch(packet);
    if (packet.t === "READY") this.#settle();
  }
}
