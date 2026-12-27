import { type ChildProcess, spawn } from "node:child_process";
import { open as openFile } from "node:fs/promises";
import { createReadStream } from "node:fs";
import type { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { AypaError } from "../errors.js";
import { isOggOpus, RATE, readOgg, samplesOf } from "./opus.js";

/** A file, a link to an audio file or radio stream, or a stream with audio in any format. */
export type AudioSource = string | URL | Readable;

export interface OpenOptions {
  ffmpeg: string;
  /** 1 is the original volume. */
  volume: number;
  /** Seconds to leave out at the beginning. */
  start: number;
}

/** Packets to keep ready, which is 2 seconds. */
const BUFFER = 100;
/** Enough for the first page of an Ogg file. */
const PEEK = 128;
/** What a playlist from the internet may point to, so that it cannot open files on this computer. */
const WEB_PROTOCOLS = "http,https,httpproxy,tcp,tls,crypto,data";
/** Goes on after the connection to a website breaks off. */
const RECONNECT = ["-reconnect", "1", "-reconnect_streamed", "1", "-reconnect_delay_max", "5"];

/** Audio that is being read, as Opus packets. */
export class Audio {
  readonly #packets: Buffer[] = [];
  readonly #stop: () => void;
  #ended = false;
  #closed = false;
  /** Goes on reading once there is space again. */
  #more: (() => void) | undefined;
  /** In seconds. Null for live streams, or if it is not known. */
  duration: number | null = null;
  /** Why the audio ended too early. */
  error: Error | undefined;
  /** Resolves with the first packet. Rejects if there is none. */
  readonly started: Promise<void>;

  constructor(packets: AsyncIterable<Buffer>, stop: () => void) {
    this.#stop = stop;
    this.started = new Promise((resolve, reject) => {
      void this.#fill(packets, resolve).then(() => reject(this.error ?? new AypaError("There is no audio in this")));
    });
    // Whoever opened it sees the error. Without this, closing it early would crash the bot.
    this.started.catch(() => {});
  }

  /** Whether everything was read. */
  get done(): boolean {
    return this.#ended && !this.#packets.length;
  }

  read(): Buffer | undefined {
    const packet = this.#packets.shift();
    if (this.#packets.length < BUFFER / 2) this.#more?.();
    return packet;
  }

  /** Leaves out some audio, as far as it is loaded already. Returns the seconds left out. */
  drop(seconds: number): number {
    let samples = 0;
    while (samples < seconds * RATE && this.#packets.length > 1) samples += samplesOf(this.read()!);
    return samples / RATE;
  }

  close(): void {
    if (this.#closed) return;
    this.#closed = true;
    this.#stop();
    this.#more?.();
  }

  async #fill(packets: AsyncIterable<Buffer>, started: () => void): Promise<void> {
    try {
      for await (const packet of packets) {
        if (this.#closed) break;
        this.#packets.push(packet);
        started();
        if (this.#packets.length >= BUFFER) await new Promise<void>((resolve) => (this.#more = resolve));
      }
    } catch (error) {
      if (!this.#closed) this.error = error instanceof Error ? error : new AypaError(String(error));
    }
    this.#ended = true;
  }
}

/** Whether the audio can be opened more than once. */
export function canReopen(source: AudioSource): source is string | URL {
  return typeof source === "string" || source instanceof URL;
}

/** Opens audio and waits until it can be played. */
export async function openAudio(source: AudioSource, options: OpenOptions): Promise<Audio> {
  const unchanged = options.volume === 1 && options.start === 0;
  let audio: Audio;
  if (canReopen(source)) {
    const link = webLink(source);
    if (link) audio = convert(["-protocol_whitelist", WEB_PROTOCOLS, ...RECONNECT, "-i", link], options);
    else {
      const file = source instanceof URL ? fileURLToPath(source) : source;
      const start = await peekFile(file);
      if (unchanged && isOggOpus(start)) audio = direct(createReadStream(file));
      // Without "file:", a name such as "concat:..." or "-y" would mean something else.
      else audio = convert(["-i", `file:${file}`], options);
    }
  } else {
    const start = await peekStream(source);
    audio = unchanged && isOggOpus(start) ? direct(source) : convert(["-i", "pipe:0"], options, source);
  }
  try {
    await audio.started;
  } catch (error) {
    audio.close();
    throw error;
  }
  return audio;
}

function webLink(source: string | URL): string | undefined {
  const text = String(source);
  if (/^https?:\/\//i.test(text)) return text;
  if (source instanceof URL && source.protocol !== "file:") throw new AypaError(`Links have to start with https:// or http://, got "${source.protocol}"`);
  return undefined;
}

async function peekFile(file: string): Promise<Buffer> {
  try {
    const handle = await openFile(file);
    try {
      const { buffer, bytesRead } = await handle.read(Buffer.alloc(PEEK), 0, PEEK);
      return buffer.subarray(0, bytesRead);
    } finally {
      await handle.close();
    }
  } catch (cause) {
    const code = (cause as NodeJS.ErrnoException).code;
    throw new AypaError(code === "ENOENT" ? `There is no file "${file}"` : `Could not open "${file}": ${(cause as Error).message}`, { cause });
  }
}

/** Looks at the start of a stream without taking it out. */
async function peekStream(stream: Readable): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const stop = () => {
      stream.off("readable", look);
      stream.off("end", empty);
      stream.off("error", fail);
      stream.off("close", empty);
    };
    const look = () => {
      const chunk = stream.read() as Buffer | string | null;
      if (chunk === null) return;
      stop();
      if (typeof chunk === "string") {
        reject(new AypaError("The stream has to contain bytes, not text"));
        return;
      }
      stream.unshift(chunk);
      resolve(chunk);
    };
    const empty = () => {
      stop();
      reject(new AypaError("There is no audio in this stream"));
    };
    const fail = (error: Error) => {
      stop();
      reject(error);
    };
    if (stream.destroyed || stream.readableEnded) return empty();
    stream.on("readable", look);
    stream.on("end", empty);
    stream.on("error", fail);
    stream.on("close", empty);
  });
}

function direct(stream: Readable): Audio {
  return new Audio(readOgg(stream), () => stream.destroy());
}

/** Lets FFmpeg turn any format into Opus. */
function convert(input: string[], { ffmpeg, volume, start }: OpenOptions, stream?: Readable): Audio {
  const args = [
    ...["-hide_banner", "-nostats", "-loglevel", "level+info"],
    ...(stream ? [] : ["-nostdin"]),
    ...(start ? ["-ss", String(start)] : []),
    ...input,
    ...["-map", "0:a:0", "-map_metadata", "-1"],
    ...(volume === 1 ? [] : ["-af", `volume=${volume}`]),
    ...["-c:a", "libopus", "-b:a", "96k", "-ar", String(RATE), "-ac", "2", "-frame_duration", "20"],
    // Small pages, so that live streams arrive without a delay.
    ...["-page_duration", "20000", "-flush_packets", "1", "-f", "ogg", "pipe:1"],
  ];
  const child = spawn(ffmpeg, args, { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
  const failure = watch(child, (duration) => (audio.duration = duration));
  // FFmpeg may stop reading before the end.
  child.stdin.on("error", () => {});
  let broken: Error | undefined;
  if (stream) {
    stream.on("error", (error) => {
      broken = error;
      child.kill();
    });
    stream.pipe(child.stdin);
  }
  const packets = async function* () {
    yield* readOgg(child.stdout);
    const error = await failure;
    if (broken ?? error) throw broken ?? error;
  };
  const audio = new Audio(packets(), () => {
    child.kill();
    child.stdout.destroy();
    stream?.destroy();
  });
  return audio;
}

/** Reads what FFmpeg says. Resolves with an error if it did not work. */
function watch(child: ChildProcess, onDuration: (seconds: number) => void): Promise<Error | undefined> {
  let text = "";
  let known = false;
  const errors: string[] = [];
  child.stderr!.setEncoding("utf8").on("data", (chunk: string) => {
    const lines = (text + chunk).split(/\r?\n/);
    text = lines.pop()!.slice(0, 10_000);
    for (const line of lines) {
      const [, hours, minutes, seconds] = (!known && /Duration: (\d+):(\d+):([\d.]+)/.exec(line)) || [];
      if (hours) {
        known = true;
        onDuration(Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds));
      }
      const [, error] = /\[(?:error|fatal)\] (.+)/.exec(line) ?? [];
      if (error && errors.length < 5) errors.push(error);
    }
  });
  return new Promise((resolve) => {
    child.on("error", (cause: NodeJS.ErrnoException) => {
      const missing = 'This audio needs FFmpeg, which is not installed. Get it from https://ffmpeg.org, or set its path: voice({ ffmpeg: "..." })';
      resolve(new AypaError(cause.code === "ENOENT" ? missing : `FFmpeg could not start: ${cause.message}`, { cause }));
    });
    child.on("close", (code) => resolve(code ? new AypaError(`Could not play this audio: ${errors[0] ?? `FFmpeg stopped with code ${code}`}`) : undefined));
  });
}
