import type { DAVESession } from "@snazzah/davey";
import { AypaError } from "../errors.js";
import { SILENCE } from "./opus.js";

export type Davey = typeof import("@snazzah/davey");

/** The numbers of the messages about end-to-end encryption. */
export const DaveOp = {
  prepareTransition: 21,
  executeTransition: 22,
  transitionReady: 23,
  prepareEpoch: 24,
  externalSender: 25,
  keyPackage: 26,
  proposals: 27,
  commitWelcome: 28,
  announceCommit: 29,
  welcome: 30,
  invalidCommit: 31,
} as const;

/** The number for audio, as opposed to video. */
const AUDIO = 0;
/** Unreadable packets in a row after which something must be wrong. A few are normal while people join. */
const MAX_FAILURES = 36;
/** Seconds in which packets from before a change are still accepted. */
const LATE = 10;

export interface DaveSender {
  json(op: number, d: unknown): void;
  binary(op: number, data: Buffer): void;
}

let loaded: Promise<Davey> | undefined;

/** Loads the package that does the end-to-end encryption, which only bots with voice need. */
export function loadDavey(): Promise<Davey> {
  return (loaded ??= import("@snazzah/davey").then(
    (module) => (module as { default?: Davey }).default ?? module,
    (cause: unknown) => {
      loaded = undefined;
      throw new AypaError("Voice needs one more package for Discord's encryption. Run: yarn add @snazzah/davey", { cause });
    },
  ));
}

/** End-to-end encryption between everyone in the voice channel, called DAVE by Discord. */
export class Dave {
  readonly #davey: Davey;
  readonly #userId: string;
  readonly #channelId: string;
  readonly #send: DaveSender;
  /** Everyone else in the channel, according to the voice server. */
  readonly #others: ReadonlySet<string>;
  #session: DAVESession | undefined;
  #version: number;
  /** Whether everyone sends without this encryption at the moment. */
  #off: boolean;
  /** Protocol versions by the ID of the change that starts them. */
  readonly #pending = new Map<number, number>();
  #lastChange = 0;
  #failures = 0;

  constructor(davey: Davey, version: number, userId: string, channelId: string, others: ReadonlySet<string>, send: DaveSender) {
    this.#davey = davey;
    this.#version = version;
    this.#off = version === 0;
    this.#userId = userId;
    this.#channelId = channelId;
    this.#others = others;
    this.#send = send;
    this.#start();
  }

  /** Whether what the bot sends is end-to-end encrypted. */
  get active(): boolean {
    return !this.#off && Boolean(this.#session?.canEncrypt);
  }

  /** A message about encryption that came as JSON. */
  json(op: number, d: { transition_id: number; protocol_version: number; epoch: number }): void {
    if (op === DaveOp.prepareTransition) this.#prepare(d.transition_id, d.protocol_version);
    else if (op === DaveOp.executeTransition) this.#execute(d.transition_id);
    else if (op === DaveOp.prepareEpoch && d.epoch === 1) {
      this.#version = d.protocol_version;
      this.#start();
    }
  }

  /** A message about encryption that came as bytes. */
  binary(op: number, data: Buffer): void {
    const session = this.#session;
    if (!session) return;
    if (op === DaveOp.externalSender || op === DaveOp.proposals) {
      try {
        if (op === DaveOp.externalSender) session.setExternalSender(data);
        else {
          const { commit, welcome } = session.processProposals(data.readUInt8(), data.subarray(1), this.#everyone());
          if (commit) this.#send.binary(DaveOp.commitWelcome, welcome ? Buffer.concat([commit, welcome]) : commit);
        }
      } catch {
        this.#recover(this.#lastChange);
      }
    } else if (op === DaveOp.announceCommit) {
      this.#change(data, (commit) => session.processCommit(commit));
    } else if (op === DaveOp.welcome) {
      this.#change(data, (welcome) => {
        session.processWelcome(welcome, this.#everyone());
        return true;
      });
    }
  }

  /**
   * Leaves the packet as it is while the bot is not in the encrypted group, for example because it is
   * alone. Returns undefined if the packet should be encrypted, but cannot be.
   */
  encrypt(packet: Buffer): Buffer | undefined {
    if (this.#off || !this.#session?.ready || packet.equals(SILENCE)) return packet;
    try {
      return this.#session.canEncrypt ? this.#session.encryptOpus(packet) : undefined;
    } catch {
      return undefined;
    }
  }

  /** Returns undefined if the packet cannot be read, which happens while people join or leave. */
  decrypt(userId: string, packet: Buffer): Buffer | undefined {
    const session = this.#session;
    if (!session || packet.equals(SILENCE)) return packet;
    if (!session.ready) return this.#off && !isEncrypted(packet) ? packet : undefined;
    try {
      const voice = session.decrypt(userId, AUDIO, packet);
      this.#failures = 0;
      return voice;
    } catch {
      if (!this.#pending.size && ++this.#failures >= MAX_FAILURES) this.#recover(this.#lastChange);
      return undefined;
    }
  }

  /** Starts over and asks to be let into the group. */
  #start(): void {
    this.#pending.clear();
    this.#failures = 0;
    if (this.#version === 0) {
      this.#session?.reset();
      this.#session?.setPassthroughMode(true);
      return;
    }
    if (this.#session) this.#session.reinit(this.#version, this.#userId, this.#channelId);
    else this.#session = new this.#davey.DAVESession(this.#version, this.#userId, this.#channelId);
    if (this.#off) this.#session.setPassthroughMode(true);
    this.#send.binary(DaveOp.keyPackage, this.#session.getSerializedKeyPackage());
  }

  /** Tells Discord that the group does not work for the bot, and asks to be added again. */
  #recover(change: number): void {
    this.#send.json(DaveOp.invalidCommit, { transition_id: change });
    this.#start();
  }

  /** The group changed because someone joined or left. */
  #change(data: Buffer, apply: (message: Buffer) => boolean): void {
    const id = data.readUInt16BE();
    try {
      if (!apply(data.subarray(2))) return;
      this.#lastChange = id;
      this.#session!.prepareTransition(id, this.#session!.protocolVersion);
      if (id === 0) return;
      this.#pending.set(id, this.#version);
      this.#send.json(DaveOp.transitionReady, { transition_id: id });
    } catch {
      this.#recover(id);
    }
  }

  #prepare(id: number, version: number): void {
    this.#pending.set(id, version);
    this.#session?.prepareTransition(id, version);
    if (version === 0) this.#session?.setPassthroughMode(true);
    // Discord does not announce the start of the first one.
    if (id === 0) this.#execute(0);
    else this.#send.json(DaveOp.transitionReady, { transition_id: id });
  }

  #execute(id: number): void {
    const version = this.#pending.get(id);
    if (version === undefined) return;
    this.#pending.delete(id);
    // The package has already done this for the first one.
    if (id !== 0 && this.#session && !this.#session.executeTransition(id)) return;
    this.#version = version;
    if (version === 0) this.#off = true;
    else if (this.#off && id !== 0) {
      this.#off = false;
      this.#session?.setPassthroughMode(false, LATE);
    }
  }

  #everyone(): string[] {
    return [...this.#others, this.#userId];
  }
}

/** End-to-end encrypted packets end with a marker. */
function isEncrypted(packet: Buffer): boolean {
  return packet.length > 2 && packet.readUInt16BE(packet.length - 2) === 0xfafa;
}
