import { openAsBlob } from "node:fs";
import { basename } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { AypaError, DiscordAPIError, RateLimitError } from "../errors.js";
import { RequestLimit } from "../limits.js";
import type { ProcessLink } from "../processes/link.js";
import { type Simulation, testMode } from "../test-mode.js";
import { type Answer, send } from "./connection.js";
import { parseRoute } from "./route.js";

/** Keep in sync with package.json. */
const VERSION = "1.10.0";
const USER_AGENT = `DiscordBot (https://github.com/Aypajs/Aypa, ${VERSION})`;
const MAX_TIMER = 2 ** 31 - 1;

/** What people see of a file. */
export interface FileDetails {
  /** What is in the picture, for people who cannot see it. Up to 1024 characters. */
  description?: string;
  /** Hide it until someone clicks on it. Default: false. */
  spoiler?: boolean;
}

/** A file to send. */
export interface FileUpload extends FileDetails {
  /** The name of the file. */
  name: string;
  /** The content of the file. */
  data: Uint8Array | Blob | string;
}

/** A file on the bot's computer to send. It is read while it is sent, so even large ones need little memory. */
export interface LocalFile extends FileDetails {
  /** Where the file is, such as `"./pictures/cat.png"`. Never use a path that people can choose. */
  path: string;
  /** The name that people see. Default: the name of the file. */
  name?: string;
}

/** The name that people see. */
export function fileName(file: FileUpload | LocalFile): string {
  return "path" in file ? (file.name ?? basename(file.path)) : file.name;
}

export interface RequestOptions {
  /** Sent as JSON, unless it is a `FormData`. */
  body?: unknown;
  /** Lists are sent as several values with the same name. */
  query?: Record<string, string | number | boolean | readonly string[] | undefined>;
  /** Files to send with it. */
  files?: readonly (FileUpload | LocalFile)[];
  /** Shown in the server's audit log. */
  reason?: string;
  /** Acts for a person who logged in with Discord, instead of the bot. */
  accessToken?: string;
  /** Whether this answers an interaction. Discord does not count these to the bot's 50 requests per second. @internal */
  answer?: boolean;
}

export interface RestOptions {
  /** API root. Change it to go through a proxy. */
  baseURL?: string;
  /** Milliseconds before a request attempt is abandoned. Default: 15000. */
  timeout?: number;
  /** Extra attempts after a network or server error. POST requests are never repeated. Default: 3. */
  retries?: number;
  /** Longest rate limit, in milliseconds, to wait out before failing with a RateLimitError. Default: 60000. */
  maxWait?: number;
}

/** An HTTP method. */
export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

interface Job {
  method: Method;
  url: string;
  route: string;
  major: string;
  /** Whether the request counts towards the bot-wide limit. */
  global: boolean;
  headers: Record<string, string>;
  body: string | FormData | undefined;
  files: readonly (FileUpload | LocalFile)[] | undefined;
  failures: number;
  resolve(value: unknown): void;
  reject(error: Error): void;
}

/** One rate limit bucket and the requests waiting for it. */
interface Lane {
  key: string;
  queue: Job[];
  inflight: number;
  limit: number;
  remaining: number;
  /** When the current window ends; Infinity until Discord has told us. */
  resetAt: number;
  /** True until the first response of the current window arrives. */
  fresh: boolean;
  timer?: NodeJS.Timeout;
  /** Whether it waits for the bot's other processes. */
  asking?: boolean;
}

/** Sends requests to Discord's HTTP API, staying within its rate limits. */
export class Rest {
  readonly #headers: Record<string, string>;
  readonly #baseURL: string;
  readonly #timeout: number;
  readonly #retries: number;
  readonly #maxWait: number;
  readonly #lanes = new Map<string, Lane>();
  /** Route -> the bucket ID Discord reported for it. */
  readonly #buckets = new Map<string, string>();
  #sweepAt = 1000;
  readonly #limit = new RequestLimit();
  /** Asks for every request if the bot runs in several processes, because they share the limit. */
  #link: ProcessLink | undefined;
  #simulation: Pick<Simulation, "request"> | undefined;

  constructor(token: string | undefined, options: RestOptions = {}) {
    this.#headers = { "user-agent": USER_AGENT };
    if (token) this.#headers.authorization = `Bot ${token}`;
    this.#baseURL = (options.baseURL ?? "https://discord.com/api/v10").replace(/\/+$/, "");
    this.#timeout = options.timeout ?? 15_000;
    this.#retries = options.retries ?? 3;
    this.#maxWait = options.maxWait ?? 60_000;
  }

  /** Answers all requests in tests. @internal */
  simulate(simulation: Pick<Simulation, "request">): void {
    this.#simulation = simulation;
  }

  /** Shares the limit with the bot's other processes. @internal */
  share(link: ProcessLink): void {
    this.#link = link;
    link.onBlocked = (ms) => this.#limit.block(ms);
  }

  /** Reads something. */
  get<T = unknown>(path: string, options?: RequestOptions): Promise<T> {
    return this.request<T>("GET", path, options);
  }

  /** Makes something new. */
  post<T = unknown>(path: string, options?: RequestOptions): Promise<T> {
    return this.request<T>("POST", path, options);
  }

  /** Sets something. */
  put<T = unknown>(path: string, options?: RequestOptions): Promise<T> {
    return this.request<T>("PUT", path, options);
  }

  /** Changes a part of something. */
  patch<T = unknown>(path: string, options?: RequestOptions): Promise<T> {
    return this.request<T>("PATCH", path, options);
  }

  /** Deletes something. */
  delete<T = unknown>(path: string, options?: RequestOptions): Promise<T> {
    return this.request<T>("DELETE", path, options);
  }

  /** Calls any endpoint, e.g. `request("GET", "/users/@me")`. Resolves to undefined for empty responses. */
  async request<T = unknown>(method: Method, path: string, options: RequestOptions = {}): Promise<T> {
    if (!path.startsWith("/")) throw new AypaError(`API paths must start with "/", got "${path}"`);
    if (testMode.simulate) {
      const simulation = this.#simulation ?? testMode.ownerOfWebhook?.(path);
      if (simulation) return simulation.request(method, path, options) as Promise<T>;
      throw new AypaError(`${method} ${path} was not sent, because this is a test. Only clients that are made after importing "aypa/testing" can be tested`);
    }

    const url = new URL(this.#baseURL + path);
    for (const [key, value] of Object.entries(options.query ?? {})) {
      if (value === undefined) continue;
      for (const item of typeof value === "object" ? value : [value]) url.searchParams.append(key, String(item));
    }

    const headers = { ...this.#headers };
    if (options.reason) headers["x-audit-log-reason"] = encodeURIComponent(options.reason);
    if (options.accessToken !== undefined) headers.authorization = `Bearer ${options.accessToken}`;
    let body: string | FormData | undefined;
    const files = options.files?.length ? options.files : undefined;
    if (options.body instanceof FormData) {
      body = options.body;
    } else if (options.body !== undefined) {
      if (!files) headers["content-type"] = "application/json";
      body = JSON.stringify(options.body);
    }

    const { route, major } = parseRoute(path);
    return new Promise<unknown>((resolve, reject) => {
      const lane = this.#lane(`${method} ${route}`, major);
      lane.queue.push({
        method,
        url: url.href,
        route,
        major,
        global: !options.answer && !path.startsWith("/interactions/"),
        headers,
        body,
        files,
        failures: 0,
        resolve,
        reject,
      });
      this.#drain(lane);
    }) as Promise<T>;
  }

  #lane(route: string, major: string): Lane {
    const key = `${this.#buckets.get(route) ?? route}:${major}`;
    let lane = this.#lanes.get(key);
    if (!lane) {
      if (this.#lanes.size >= this.#sweepAt) {
        const now = performance.now();
        for (const [k, l] of this.#lanes) {
          const limited = l.resetAt !== Infinity && l.resetAt > now;
          if (!l.queue.length && !l.inflight && !limited) this.#lanes.delete(k);
        }
        this.#sweepAt = Math.max(1000, this.#lanes.size * 2);
      }
      // The limit is unknown until the first response, so start with a single request.
      lane = { key, queue: [], inflight: 0, limit: 1, remaining: 1, resetAt: Infinity, fresh: true };
      this.#lanes.set(key, lane);
    }
    return lane;
  }

  /** Sends as many queued requests as the limits allow, then schedules itself for the rest. */
  #drain(lane: Lane, allowed = false): void {
    if (lane.timer || lane.asking) return;
    while (lane.queue.length) {
      const job = lane.queue[0]!;
      const now = performance.now();
      if (now >= lane.resetAt) {
        lane.remaining = lane.limit - lane.inflight;
        lane.resetAt = Infinity;
        lane.fresh = true;
      }

      let wait = job.global ? this.#limit.wait(now) : 0;
      if (lane.remaining <= 0) {
        if (lane.resetAt !== Infinity) wait = Math.max(wait, lane.resetAt - now);
        else if (lane.inflight > 0) return; // The pending response drains the lane again.
      }
      if (wait > this.#maxWait) {
        for (const j of lane.queue.splice(0)) j.reject(new RateLimitError(j.method, j.route, wait));
        return;
      }
      if (wait > 0) {
        lane.timer = setTimeout(() => {
          lane.timer = undefined;
          this.#drain(lane);
        }, Math.min(Math.ceil(wait), MAX_TIMER));
        return;
      }

      if (job.global && this.#link && !allowed) {
        void this.#askToSend(lane, this.#link);
        return;
      }
      allowed = false;
      lane.queue.shift();
      lane.remaining--;
      lane.inflight++;
      if (job.global) this.#limit.take();
      void this.#send(lane, job);
    }
  }

  async #askToSend(lane: Lane, link: ProcessLink): Promise<void> {
    lane.asking = true;
    await link.request();
    lane.asking = false;
    // The limits may have changed in the meantime, so everything is checked again.
    this.#drain(lane, true);
  }

  async #send(lane: Lane, job: Job): Promise<void> {
    let response: Answer | undefined;
    let data: unknown;
    let failure: unknown;
    try {
      // Here and not earlier, because opening a file takes a moment, and later messages would overtake this one.
      if (job.files) [job.body, job.files] = [await formOf(job.files, job.body), undefined];
      response = await send(job, this.#timeout);
      data = parseBody(response.text);
    } catch (error) {
      failure = error;
    }

    lane.inflight--;
    if (response) lane = this.#sync(lane, job, response);

    if (response?.status === 429) {
      const body = data as { retry_after?: number; global?: boolean } | string | undefined;
      const json = typeof body === "object" ? body : undefined;
      const seconds = json?.retry_after ?? Number(response.header("retry-after") ?? 1);
      const wait = (Number.isFinite(seconds) ? seconds : 1) * 1000;
      // A 429 without Discord's JSON body comes from Cloudflare and covers everything.
      if (json?.global || !json) {
        this.#limit.block(wait);
        this.#link?.blocked(wait);
      } else {
        lane.remaining = 0;
        lane.resetAt = performance.now() + wait;
        lane.fresh = false;
      }
      lane.queue.unshift(job);
    } else if (failure instanceof AypaError) {
      job.reject(failure);
    } else if (failure !== undefined || response!.status >= 500) {
      if (job.method !== "POST" && job.failures < this.#retries) {
        this.#drain(lane);
        await sleep(500 * 2 ** job.failures++);
        lane.queue.unshift(job);
      } else if (failure !== undefined) {
        const reason = failure instanceof Error ? failure.message : String(failure);
        job.reject(new AypaError(`${job.method} ${job.route} failed: ${reason}`, { cause: failure }));
      } else {
        job.reject(apiError(job, response!.status, data));
      }
    } else if (response!.status < 300) {
      job.resolve(data);
    } else {
      job.reject(apiError(job, response!.status, data));
    }
    this.#drain(lane);
  }

  /** Applies rate limit headers, moving the lane if Discord reports a different bucket. */
  #sync(lane: Lane, job: Job, response: Answer): Lane {
    const bucket = response.header("x-ratelimit-bucket");
    if (!bucket) return lane;

    this.#buckets.set(`${job.method} ${job.route}`, bucket);
    const key = `${bucket}:${job.major}`;
    if (lane.key !== key) {
      if (this.#lanes.get(lane.key) === lane) this.#lanes.delete(lane.key);
      const existing = this.#lanes.get(key);
      if (existing) {
        existing.queue.push(...lane.queue.splice(0));
        lane = existing;
      } else {
        lane.key = key;
        this.#lanes.set(key, lane);
      }
    }

    const remaining = Number(response.header("x-ratelimit-remaining"));
    const resetAt = performance.now() + Number(response.header("x-ratelimit-reset-after")) * 1000;
    lane.limit = Number(response.header("x-ratelimit-limit")) || 1;
    if (lane.fresh) {
      // Requests still in flight may not be counted in this response yet.
      lane.remaining = remaining - lane.inflight;
      lane.resetAt = resetAt;
      lane.fresh = false;
    } else {
      // Responses can arrive out of order, so only ever tighten within a window.
      lane.remaining = Math.min(lane.remaining, remaining);
      lane.resetAt = Math.max(lane.resetAt, resetAt);
    }
    return lane;
  }
}

/** Files go together with the JSON in one form. */
async function formOf(files: readonly (FileUpload | LocalFile)[], json: Job["body"]): Promise<FormData> {
  const form = new FormData();
  if (typeof json === "string") form.set("payload_json", json);
  for (const [i, file] of files.entries()) form.set(`files[${i}]`, await contentOf(file), fileName(file));
  return form;
}

async function contentOf(file: FileUpload | LocalFile): Promise<Blob> {
  if (!("path" in file)) return file.data instanceof Blob ? file.data : new Blob([file.data]);
  try {
    return await openAsBlob(file.path);
  } catch (cause) {
    throw new AypaError(`Cannot read the file "${file.path}"`, { cause });
  }
}

function parseBody(text: string): unknown {
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function apiError(job: Job, status: number, data: unknown): DiscordAPIError {
  const body = (typeof data === "object" ? data : undefined) as
    | { code?: number; message?: string; errors?: unknown }
    | undefined;
  return new DiscordAPIError(status, body?.code ?? 0, job.method, job.route, body?.message ?? "Unknown error", body?.errors);
}
