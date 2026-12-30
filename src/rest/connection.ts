import http from "node:http";
import https from "node:https";
import { promisify } from "node:util";
import { gunzip } from "node:zlib";

/** Where Node.js keeps what `fetch()` sends requests with. */
const DISPATCHER = Symbol.for("undici.globalDispatcher.1");
/** Newer versions of Node.js use this one, and only keep the other for older packages. */
const NEW_DISPATCHER = Symbol.for("undici.globalDispatcher.2");
/** How long to keep a connection that nobody uses. Discord closes them after about 6 minutes. */
const KEEP_OPEN = 240_000;

type Dispatcher = NonNullable<RequestInit["dispatcher"]>;

/** What to send. */
export interface OutgoingRequest {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: string | FormData | undefined;
}

/** What came back. */
export interface Answer {
  status: number;
  header(name: string): string | null;
  text: string;
}

const agent = { keepAlive: true, timeout: KEEP_OPEN };
const agents = { "http:": new http.Agent(agent), "https:": new https.Agent(agent) };
const unzip = promisify(gunzip);
let ownDispatcher: { from: object; dispatcher: Dispatcher } | undefined;
let checked: { fetch: unknown; older?: object; newer?: object; custom: boolean } | undefined;

/**
 * Sends one request. `fetch()` takes about twice as long as `node:https`, so it is only used for files, and if the
 * bot changed how it works, for example to go through a proxy.
 */
export async function send(request: OutgoingRequest, timeout: number): Promise<Answer> {
  const custom = isCustom();
  if (!custom && !(request.body instanceof FormData)) {
    const answer = await sendDirectly(request, timeout);
    // Only `fetch()` knows how to follow a redirect.
    if (answer.status < 300 || answer.status >= 400 || !answer.header("location")) return answer;
  }
  const { url, ...init } = request;
  const response = await fetch(url, { ...init, dispatcher: custom ? undefined : openConnections(), signal: AbortSignal.timeout(timeout) });
  return { status: response.status, header: (name) => response.headers.get(name), text: await response.text() };
}

function sendDirectly({ method, url, headers, body }: OutgoingRequest & { body?: unknown }, timeout: number): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const secure = target.protocol === "https:";
    const sent: Record<string, string | number> = { ...headers, "accept-encoding": "gzip" };
    if (typeof body === "string") sent["content-length"] = Buffer.byteLength(body);
    const request = (secure ? https : http).request(target, { method, headers: sent, agent: agents[secure ? "https:" : "http:"] });
    const fail = (error: Error) => {
      clearTimeout(timer);
      reject(error);
      request.destroy();
    };
    // Also covers a response that stops in the middle.
    const timer = setTimeout(() => fail(new Error(`No answer within ${timeout} ms`)), timeout);
    request.on("error", fail).on("response", (response) => {
      const chunks: Buffer[] = [];
      response
        .on("data", (chunk: Buffer) => chunks.push(chunk))
        .on("error", fail)
        .on("end", () => {
          clearTimeout(timer);
          const bytes = Buffer.concat(chunks);
          const answer = (text: Buffer) =>
            resolve({ status: response.statusCode!, header: (name) => (response.headers[name] as string | undefined) ?? null, text: text.toString() });
          if (response.headers["content-encoding"] === "gzip" && bytes.length) unzip(bytes).then(answer, reject);
          else answer(bytes);
        });
    });
    request.end(body);
  });
}

/** Whether the bot has its own `fetch()`, or its own settings for it. */
function isCustom(): boolean {
  const { fetch } = globalThis;
  const { [DISPATCHER]: older, [NEW_DISPATCHER]: newer } = globalThis as { [DISPATCHER]?: object; [NEW_DISPATCHER]?: object };
  if (checked?.fetch !== fetch || checked.older !== older || checked.newer !== newer) {
    // Someone's own settings may be in only one of the two. Node.js 26 has a wrapper around the newer one in the older.
    const custom = [newer, older === newer || older?.constructor.name === "Dispatcher1Wrapper" ? undefined : older].some((one) => one && !isDefault(one));
    // The one of Node.js loads this, which no other code can. If that ever changes, requests only get slower.
    checked = { fetch, older, newer, custom: custom || !Function.prototype.toString.call(fetch).includes("internal/deps/undici/undici") };
  }
  return checked.custom;
}

/**
 * Keeps connections to Discord open between requests. By itself, `fetch()` closes them after 4 seconds,
 * and opening a new one takes longer than most requests. Undefined where this is not possible.
 */
function openConnections(): Dispatcher | undefined {
  // Node.js only sets it up once something of fetch() is used.
  void globalThis.Response;
  const { [DISPATCHER]: older, [NEW_DISPATCHER]: newer } = globalThis as { [DISPATCHER]?: object; [NEW_DISPATCHER]?: object };
  const current = newer ?? older;
  if (!current || !isDefault(current)) return undefined;
  if (ownDispatcher?.from !== current) {
    const Agent = current.constructor as new (options: object) => Dispatcher;
    ownDispatcher = { from: current, dispatcher: new Agent({ keepAliveTimeout: KEEP_OPEN }) };
  }
  return ownDispatcher.dispatcher;
}

/** Whether nobody has changed how `fetch()` sends requests. */
function isDefault(dispatcher: object): boolean {
  if (dispatcher.constructor.name !== "Agent") return false;
  const symbol = Object.getOwnPropertySymbols(dispatcher).find(({ description }) => description === "options");
  const options = symbol && (dispatcher as Record<symbol, unknown>)[symbol];
  // Node.js 24 fills in "maxOrigins: Infinity" by itself.
  return typeof options === "object" && options !== null && Object.values(options).every((value) => value === undefined || value === Infinity);
}
