/** Where Node.js keeps what `fetch()` sends requests with. */
const DISPATCHER = Symbol.for("undici.globalDispatcher.1");
/** Newer versions of Node.js use this one, and only keep the other for older packages. */
const NEW_DISPATCHER = Symbol.for("undici.globalDispatcher.2");
/** How long to keep a connection that nobody uses. Discord closes them after about 6 minutes. */
const KEEP_OPEN = 240_000;

type Dispatcher = NonNullable<RequestInit["dispatcher"]>;

let own: { from: object; agent: Dispatcher } | undefined;

/**
 * Keeps connections to Discord open between requests. By itself, `fetch()` closes them after 4 seconds,
 * and opening a new one takes longer than most requests. Undefined where this is not possible, and if the
 * bot has its own settings for `fetch()`, such as a proxy.
 */
export function openConnections(): Dispatcher | undefined {
  // Node.js only sets it up once something of fetch() is used.
  void globalThis.Response;
  const { [DISPATCHER]: older, [NEW_DISPATCHER]: newer } = globalThis as { [DISPATCHER]?: object; [NEW_DISPATCHER]?: object };
  const current = newer ?? older;
  if (!current || !isDefault(current)) return undefined;
  // Someone's own settings may be in only one of the two. Node.js 26 has a wrapper around the newer one here.
  if (older && older !== current && older.constructor.name !== "Dispatcher1Wrapper" && !isDefault(older)) return undefined;
  if (own?.from !== current) {
    const Agent = current.constructor as new (options: object) => Dispatcher;
    own = { from: current, agent: new Agent({ keepAliveTimeout: KEEP_OPEN }) };
  }
  return own.agent;
}

/** Whether nobody has changed how `fetch()` sends requests. */
function isDefault(dispatcher: object): boolean {
  if (dispatcher.constructor.name !== "Agent") return false;
  const symbol = Object.getOwnPropertySymbols(dispatcher).find(({ description }) => description === "options");
  const options = symbol && (dispatcher as Record<symbol, unknown>)[symbol];
  // Node.js 24 fills in "maxOrigins: Infinity" by itself.
  return typeof options === "object" && options !== null && Object.values(options).every((value) => value === undefined || value === Infinity);
}
