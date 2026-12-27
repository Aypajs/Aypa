import { EventEmitter } from "node:events";
import { createWriteStream } from "node:fs";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { Client } from "../client.js";
import { AypaError } from "../errors.js";
import { Connection, type ConnectionOptions } from "./connection.js";
import type { Davey } from "./dave.js";
import { Listener, type ListenOptions, Speakers } from "./listener.js";
import { RATE, samplesOf, SILENCE, SILENCE_SAMPLES } from "./opus.js";
import { type Audio, type AudioSource, canReopen, openAudio } from "./source.js";

/** Silent packets at the end of a sound, because Discord fills gaps with a guess otherwise. */
const TAIL = 5;
/** Milliseconds that the player catches up with after the computer was busy. */
const MAX_LAG = 200;
const MAX_VOLUME = 2;

export interface TrackOptions {
  /** For your own messages, such as "Now playing". */
  title?: string;
  /** Anything else you want to remember, such as who asked for it. */
  data?: unknown;
  /** Seconds to leave out at the beginning. */
  start?: number;
}

/** What to repeat: nothing, the current track, or everything. */
export type LoopMode = "off" | "track" | "queue";

/** Something to play. */
export class Track {
  /** What you gave to `play()`. */
  readonly source: AudioSource;
  /** What you gave as `title`. */
  readonly title: string | null;
  /** What you gave as `data`. */
  readonly data: unknown;
  /** In seconds. Null before it starts, for live streams, and if it is not known. */
  duration: number | null = null;
  /** How much was played, in seconds. */
  position: number;
  /** Resolves when it was played, skipped or stopped, or did not work. */
  readonly finished: Promise<void>;
  /** @internal */
  declare readonly finish: () => void;

  constructor(source: AudioSource, { title, data, start = 0 }: TrackOptions = {}) {
    if (!(start >= 0 && Number.isFinite(start))) throw new AypaError(`"start" has to be a number of seconds, got ${start}`);
    this.source = source;
    this.title = title ?? null;
    this.data = data;
    this.position = start;
    const { promise, resolve } = Promise.withResolvers<void>();
    this.finished = promise;
    Object.defineProperty(this, "finish", { value: resolve });
  }
}

/** What each event of a player passes to its listeners. */
export interface PlayerEvents {
  /** A track started to play. */
  trackStart: [track: Track];
  /** Also when it was skipped or stopped. */
  trackEnd: [track: Track];
  /** A track could not be played. The next one starts by itself. Without a handler, this goes to `client.on("error")`. */
  trackError: [error: Error, track: Track];
  /** The last track is over and nothing is waiting. */
  idle: [];
  /** The bot left the channel for good. `error` is set if it did not want to. */
  leave: [reason: string, error?: Error];
  /** Someone started talking. Only with `listen: true`. */
  speakStart: [userId: string];
  /** Someone stopped talking. Only with `listen: true`. */
  speakEnd: [userId: string];
}

/** The bot in a voice channel. */
export class Player extends EventEmitter<PlayerEvents> {
  /** The ID of the server. */
  readonly guildId: string;
  /** What to repeat. Default: "off". Streams can only be played once. */
  loop: LoopMode = "off";
  readonly #client: Client;
  readonly #ffmpeg: string;
  readonly #connection: Connection;
  readonly #queue: Track[] = [];
  readonly #listeners = new Set<Listener>();
  readonly #speakers: Speakers;
  #listening: boolean;
  #left = false;
  #current: { track: Track; audio: Audio } | undefined;
  /** Changes when something else should play, so that audio that was still loading can be ignored. */
  #turn = 0;
  #loading = false;
  /** Changes when the current track is opened again, because only the last time counts. */
  #attempt = 0;
  #paused = false;
  #volume = 1;
  #timer: NodeJS.Timeout | undefined;
  /** When the next packet is due. */
  #next = 0;
  /** Silent packets that are still to be sent. */
  #tail = 0;

  /** @internal */
  constructor(client: Client, davey: Davey, guildId: string, options: ConnectionOptions, ffmpeg: string, onLeave: () => void) {
    // Sends rejections from async event handlers to the client's "error" event.
    super({ captureRejections: true });
    this.guildId = guildId;
    this.#client = client;
    this.#ffmpeg = ffmpeg;
    this.#listening = options.listen;
    this.#speakers = new Speakers(
      (userId) => this.#emit("speakStart", userId),
      (userId) => this.#emit("speakEnd", userId),
    );
    this.#connection = new Connection(client, davey, guildId, options, {
      ready: () => this.#run(),
      left: (reason, error) => {
        onLeave();
        this.#end(reason, error);
      },
      userLeft: (userId) => {
        this.#speakers.left(userId);
        for (const listener of this.#listeners) if (listener.userId === userId) listener.end();
      },
      audio: (userId, packet, timestamp) => {
        this.#speakers.heard(userId);
        for (const listener of this.#listeners) if (listener.userId === userId) listener.packet(packet, timestamp);
      },
    });
  }

  [Symbol.for("nodejs.rejection")](error: Error): void {
    this.#client.emit("error", error);
  }

  /** @internal */
  get connection(): Connection {
    return this.#connection;
  }

  /** The ID of the voice channel. */
  get channelId(): string {
    return this.#connection.channelId;
  }

  /** What is playing or paused. */
  get current(): Track | null {
    return this.#current?.track ?? null;
  }

  /** What comes next. Change it with `add()`, `remove()`, `shuffle()` and `clear()`. */
  get queue(): readonly Track[] {
    return this.#queue;
  }

  /** Whether it is paused. */
  get paused(): boolean {
    return this.#paused;
  }

  /** 1 is the original volume. */
  get volume(): number {
    return this.#volume;
  }

  /** Whether the audio is end-to-end encrypted. It is not while the bot is alone or on a stage. */
  get encrypted(): boolean {
    return this.#connection.encrypted;
  }

  /**
   * Plays a file, a link or a stream right now, instead of what is playing. The queue goes on after it.
   * Resolves when it starts, and fails if it cannot be played. To wait for the end: `await track.finished`.
   *
   * A text is a file on this computer unless it starts with https:// or http://, so check texts from
   * other people first.
   */
  async play(source: AudioSource, options?: TrackOptions): Promise<Track> {
    this.#check();
    const track = new Track(source, options);
    const turn = ++this.#turn;
    this.#loading = true;
    let audio: Audio;
    try {
      audio = await this.#open(track, track.position);
    } catch (error) {
      track.finish();
      if (turn === this.#turn) {
        this.#loading = false;
        if (!this.#current) this.#advance();
      }
      throw error;
    }
    if (turn !== this.#turn) {
      audio.close();
      track.finish();
      return track;
    }
    this.#finish();
    this.#start(track, audio);
    return track;
  }

  /** Plays something when everything before it is over. Problems go to the "trackError" event. */
  add(source: AudioSource, options?: TrackOptions): Track {
    this.#check();
    const track = new Track(source, options);
    // Until it is its turn, nobody else is there to handle an error.
    if (!canReopen(source)) source.on("error", () => {});
    this.#queue.push(track);
    if (!this.#current && !this.#loading) this.#advance();
    return track;
  }

  /** Takes a track out of the queue. Returns whether it was there. */
  remove(track: Track): boolean {
    const index = this.#queue.indexOf(track);
    if (index < 0) return false;
    this.#queue.splice(index, 1);
    discard(track);
    return true;
  }

  /** Empties the queue. The current track goes on. */
  clear(): void {
    for (const track of this.#queue.splice(0)) discard(track);
  }

  /** Puts the queue in a random order. */
  shuffle(): void {
    const queue = this.#queue;
    for (let i = queue.length - 1; i > 0; i--) {
      const other = Math.floor(Math.random() * (i + 1));
      [queue[i], queue[other]] = [queue[other]!, queue[i]!];
    }
  }

  /** Stops until `resume()`. */
  pause(): void {
    this.#paused = true;
  }

  /** Goes on after `pause()`. */
  resume(): void {
    this.#paused = false;
    this.#run();
  }

  /** Goes on with the next track, also when the current one repeats. Returns what was skipped. */
  skip(): Track | null {
    const track = this.current;
    this.#turn++;
    this.#loading = false;
    if (track && this.loop === "queue") this.#repeat(track);
    this.#finish();
    this.#advance();
    return track;
  }

  /** Stops playing and empties the queue. The bot stays in the channel. */
  stop(): void {
    this.#turn++;
    this.#loading = false;
    this.clear();
    this.#finish();
  }

  /** Jumps to a position in the current track, in seconds. Does not work for streams. */
  async seek(seconds: number): Promise<void> {
    if (!(seconds >= 0 && Number.isFinite(seconds))) throw new AypaError(`The position has to be a number of seconds, got ${seconds}`);
    if (!this.#current) throw new AypaError("Nothing is playing");
    if (!this.#canSeek()) throw new AypaError("Streams cannot jump to another position");
    await this.#reopen(seconds, false);
  }

  /**
   * From 0 to 2, where 1 is the original volume. Changes the current track within a moment, except
   * for a `Readable`, where it starts with the next track.
   */
  async setVolume(volume: number): Promise<void> {
    if (!(volume >= 0 && volume <= MAX_VOLUME)) throw new AypaError(`The volume has to be between 0 and ${MAX_VOLUME}, got ${volume}`);
    if (volume === this.#volume) return;
    this.#volume = volume;
    if (this.#current && canReopen(this.#current.track.source)) await this.#reopen(this.#canSeek() ? this.#current.track.position : 0, true);
  }

  /** Mutes or unmutes the bot, so that everyone can see it. */
  setMuted(muted: boolean): void {
    this.#check();
    this.#connection.update({ muted });
  }

  /**
   * Starts or stops hearing other people. While it does not, Discord shows the bot as deafened. Ask
   * people before you record them.
   */
  setListening(listen: boolean): void {
    this.#check();
    this.#listening = listen;
    this.#connection.update({ listen });
    if (!listen) for (const listener of this.#listeners) listener.end();
  }

  /**
   * What one person says, as an Ogg Opus stream that you can save or send to a speech service. It ends
   * after they were silent for a second, unless you change `silence`. Needs `listen: true`.
   */
  listen(userId: string, options: ListenOptions = {}): Readable {
    this.#check();
    if (!this.#listening) throw new AypaError("The bot does not listen. Join with { listen: true }");
    const listener = new Listener(userId, options, () => this.#listeners.delete(listener));
    this.#listeners.add(listener);
    return listener.stream;
  }

  /** Saves what one person says as an .ogg file. Resolves when it is complete. Takes the same options as `listen()`. */
  async record(userId: string, file: string | URL, options?: ListenOptions): Promise<void> {
    await pipeline(this.listen(userId, options), createWriteStream(file));
  }

  /** Leaves the channel. */
  leave(): void {
    this.#connection.leave();
  }

  #check(): void {
    if (this.#left) throw new AypaError("The bot is not in the voice channel anymore");
  }

  #emit<K extends keyof PlayerEvents>(event: K, ...args: PlayerEvents[K]): boolean {
    try {
      return (this.emit as (event: K, ...args: PlayerEvents[K]) => boolean).call(this, event, ...args);
    } catch (error) {
      this.#client.emit("error", error as Error);
      return true;
    }
  }

  #end(reason: string, error?: Error): void {
    this.#left = true;
    clearTimeout(this.#timer);
    this.stop();
    for (const listener of this.#listeners) listener.end();
    this.#speakers.clear();
    const heard = this.#emit("leave", reason, error);
    if (error && !heard) this.#client.emit("error", error);
  }

  #open(track: Track, start: number): Promise<Audio> {
    return openAudio(track.source, { ffmpeg: this.#ffmpeg, volume: this.#volume, start });
  }

  /** Live streams have no length, and always start with what is on now. */
  #canSeek(): boolean {
    const { track } = this.#current!;
    return canReopen(track.source) && !(track.duration === null && /^https?:/i.test(String(track.source)));
  }

  /** Opens the current track again, for another position or volume. The old audio goes on until then. */
  async #reopen(start: number, keepPosition: boolean): Promise<void> {
    const current = this.#current!;
    const { track } = current;
    const attempt = ++this.#attempt;
    // A volume change during a jump has to start from the new position.
    if (!keepPosition) track.position = start;
    const audio = await this.#open(track, start);
    // Something else may have happened in the meantime.
    if (this.#current !== current || attempt !== this.#attempt) {
      audio.close();
      return;
    }
    current.audio.close();
    current.audio = audio;
    if (!keepPosition) track.position = start;
    else if (this.#canSeek()) track.position = start + audio.drop(track.position - start);
    this.#run();
  }

  #start(track: Track, audio: Audio): void {
    this.#loading = false;
    this.#current = { track, audio };
    track.duration = audio.duration;
    this.#emit("trackStart", track);
    this.#run();
  }

  /** Ends the current track. */
  #finish(): void {
    const current = this.#current;
    if (!current) return;
    this.#current = undefined;
    current.audio.close();
    current.track.finish();
    this.#emit("trackEnd", current.track);
  }

  /** Starts the next track that works. */
  #advance(): void {
    const track = this.#queue.shift();
    if (!track) {
      if (!this.#left) this.#emit("idle");
      return;
    }
    const turn = ++this.#turn;
    this.#loading = true;
    this.#open(track, track.position).then(
      (audio) => {
        if (turn === this.#turn) this.#start(track, audio);
        else {
          audio.close();
          track.finish();
        }
      },
      (error: Error) => {
        track.finish();
        if (turn !== this.#turn) return;
        this.#loading = false;
        this.#failed(error, track);
        if (turn === this.#turn && !this.#current && !this.#loading) this.#advance();
      },
    );
  }

  #failed(error: Error, track: Track): void {
    if (!this.#emit("trackError", error, track)) this.#client.emit("error", error);
  }

  /** Puts a track at the end of the queue again, as a new one. */
  #repeat({ source, title, data }: Track, first = false): void {
    if (!canReopen(source)) return;
    const track = new Track(source, { title: title ?? undefined, data } as TrackOptions);
    if (first) this.#queue.unshift(track);
    else this.#queue.push(track);
  }

  /** Starts sending, unless it is running already. */
  #run(): void {
    if (this.#timer || this.#left) return;
    this.#next = performance.now();
    this.#tick();
  }

  /** Sends one packet, and comes back when the next one is due. */
  #tick(): void {
    this.#timer = undefined;
    // The connection starts this again when it is back.
    if (!this.#connection.ready) return;
    let samples = SILENCE_SAMPLES;
    const current = this.#paused ? undefined : this.#current;
    const packet = current?.audio.read();
    if (packet) {
      this.#connection.send(packet);
      samples = samplesOf(packet);
      current!.track.position += samples / RATE;
      this.#tail = TAIL;
    } else {
      if (this.#tail > 0) {
        this.#connection.send(SILENCE);
        if (--this.#tail === 0) this.#connection.quiet();
      }
      if (current?.audio.done) {
        const { track, audio } = current;
        if (audio.error) this.#failed(audio.error, track);
        // A handler may have started something else.
        else if (this.#current === current && this.loop !== "off") this.#repeat(track, this.loop === "track");
        if (this.#current === current) {
          this.#finish();
          if (!this.#current && !this.#loading) this.#advance();
        }
      } else if (!current && !this.#tail) return;
    }
    if (this.#timer || this.#left) return;
    const now = performance.now();
    this.#next += (samples / RATE) * 1000;
    if (this.#next < now - MAX_LAG) this.#next = now;
    this.#timer = setTimeout(() => this.#tick(), this.#next - now);
  }
}

/** Closes what will not be played. */
function discard(track: Track): void {
  if (!canReopen(track.source)) track.source.destroy();
  track.finish();
}
