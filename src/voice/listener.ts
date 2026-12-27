import { Readable } from "node:stream";
import { AypaError } from "../errors.js";
import { OggWriter, RATE, samplesOf, SILENCE, SILENCE_SAMPLES } from "./opus.js";

/** Milliseconds without a packet until someone counts as silent. */
const PAUSE = 300;
/** The longest a Node.js timer can run, which is about 24 days. */
const MAX_SECONDS = 2 ** 31 / 1000 - 1;

export interface ListenOptions {
  /** Ends after this many seconds of silence, once the person has said something. `Infinity` never does. Default: 1. */
  silence?: number;
  /** Ends after this many seconds in any case. */
  seconds?: number;
}

/** Writes down what one person says. */
export class Listener {
  readonly userId: string;
  readonly stream: Readable;
  readonly #ogg = new OggWriter();
  readonly #silence: number;
  readonly #limit: NodeJS.Timeout | undefined;
  #timer: NodeJS.Timeout | undefined;
  #over = false;
  /** The timestamp that the next packet has if nothing is missing. */
  #expected: number | undefined;

  constructor(userId: string, { silence = 1, seconds }: ListenOptions, onEnd: () => void) {
    for (const [name, value] of Object.entries({ silence, seconds })) {
      if (value !== undefined && !(value > 0)) throw new AypaError(`"${name}" has to be more than 0, got ${value}`);
    }
    this.userId = userId;
    this.#silence = silence;
    // ponytail: keeps everything in memory if nobody reads the stream, which is about 0.5 MB per minute.
    this.stream = new Readable({
      read() {},
      destroy: (error, done) => {
        clearTimeout(this.#timer);
        clearTimeout(this.#limit);
        onEnd();
        done(error);
      },
    });
    this.stream.push(this.#ogg.head());
    if (seconds !== undefined) this.#limit = setTimeout(() => this.end(), Math.min(seconds, MAX_SECONDS) * 1000);
  }

  packet(packet: Buffer, timestamp: number): void {
    if (this.#over || this.stream.destroyed) return;
    if (this.#expected !== undefined) {
      const gap = (timestamp - this.#expected) | 0;
      // It arrived after the ones that follow it. A big step back means that the numbers started over.
      if (gap < 0 && gap > -RATE) return;
      // Discord sends nothing while people are silent. Keeps the pauses as long as they were.
      const missing = Math.max(0, Math.floor(gap / SILENCE_SAMPLES));
      const longest = Math.ceil(Math.min(this.#silence, 3600) * (RATE / SILENCE_SAMPLES));
      for (let i = 0; i < Math.min(missing, longest); i++) this.stream.push(this.#ogg.packet(SILENCE));
    }
    this.#expected = (timestamp + samplesOf(packet)) >>> 0;
    this.stream.push(this.#ogg.packet(packet));
    if (this.#silence > MAX_SECONDS) return;
    if (this.#timer) this.#timer.refresh();
    else this.#timer = setTimeout(() => this.end(), this.#silence * 1000);
  }

  end(): void {
    clearTimeout(this.#timer);
    clearTimeout(this.#limit);
    if (this.stream.destroyed || this.#over) return;
    this.#over = true;
    this.stream.push(this.#ogg.end());
    this.stream.push(null);
  }
}

/** Notices when people start and stop talking. */
export class Speakers {
  readonly #timers = new Map<string, NodeJS.Timeout>();
  readonly #onStart: (userId: string) => void;
  readonly #onEnd: (userId: string) => void;

  constructor(onStart: (userId: string) => void, onEnd: (userId: string) => void) {
    this.#onStart = onStart;
    this.#onEnd = onEnd;
  }

  heard(userId: string): void {
    const timer = this.#timers.get(userId);
    if (timer) {
      timer.refresh();
      return;
    }
    this.#timers.set(userId, setTimeout(() => this.left(userId), PAUSE));
    this.#onStart(userId);
  }

  left(userId: string): void {
    const timer = this.#timers.get(userId);
    if (!timer) return;
    clearTimeout(timer);
    this.#timers.delete(userId);
    this.#onEnd(userId);
  }

  clear(): void {
    for (const timer of this.#timers.values()) clearTimeout(timer);
    this.#timers.clear();
  }
}
