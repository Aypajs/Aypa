/** Where Node.js keeps what `fetch()` sends requests with. */
const DISPATCHER = Symbol.for("undici.globalDispatcher.1");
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
  const current = (globalThis as { [DISPATCHER]?: object })[DISPATCHER];
  if (!current || !isDefault(current)) return undefined;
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
  return typeof options === "object" && options !== null && Object.values(options).every((value) => value === undefined);
}
