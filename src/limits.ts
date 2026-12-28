/** Discord allows 50 requests per second for the whole bot. */
const PER_SECOND = 50;
/** Discord allows one login per 5 seconds in each of `max_concurrency` groups. */
const LOGIN_INTERVAL = 5_000;

/** Counts requests, so that the bot stays below Discord's limit for all of them together. */
export class RequestLimit {
  #remaining = PER_SECOND;
  #resetAt = 0;
  #blockedUntil = 0;

  /** How many milliseconds the next request has to wait. */
  wait(now: number): number {
    if (now < this.#blockedUntil) return this.#blockedUntil - now;
    if (now >= this.#resetAt) {
      this.#remaining = PER_SECOND;
      this.#resetAt = now + 1000;
    }
    return this.#remaining > 0 ? 0 : this.#resetAt - now;
  }

  take(): void {
    this.#remaining--;
  }

  /** Discord said to stop for this many milliseconds. */
  block(ms: number): void {
    this.#blockedUntil = Math.max(this.#blockedUntil, performance.now() + ms);
  }
}

/** Connections that have to log in one after another. */
interface Group {
  waiting: Set<() => void>;
  /** When the next one may log in. */
  next: number;
  timer: NodeJS.Timeout | undefined;
}

/** Lets connections log in as fast as Discord allows. */
export class LoginQueue {
  /** How many groups there are, which Discord calls `max_concurrency`. */
  concurrency = 1;
  readonly #groups = new Map<number, Group>();

  /**
   * Calls `login` as soon as Discord allows this connection to log in, in the order they asked.
   * Returns a function that gives up the place in the queue.
   */
  add(shard: number, login: () => void): () => void {
    const id = shard % this.concurrency;
    const group = this.#groups.get(id) ?? { waiting: new Set(), next: 0, timer: undefined };
    this.#groups.set(id, group);
    group.waiting.add(login);
    this.#advance(group);
    return () => {
      group.waiting.delete(login);
      if (group.waiting.size) return;
      clearTimeout(group.timer);
      group.timer = undefined;
    };
  }

  #advance(group: Group): void {
    const [first] = group.waiting;
    if (!first || group.timer) return;
    const wait = group.next - performance.now();
    if (wait > 0) {
      group.timer = setTimeout(() => {
        group.timer = undefined;
        this.#advance(group);
      }, wait);
      return;
    }
    group.waiting.delete(first);
    group.next = performance.now() + LOGIN_INTERVAL;
    first();
    this.#advance(group);
  }
}
