import { createSocket, type Socket } from "node:dgram";
import type { Client } from "../client.js";
import { AypaError } from "../errors.js";
import type { GatewayEvents, RawVoiceState } from "../types/index.js";
import { chooseMode, type Cipher, type CipherMode, createCipher } from "./cipher.js";
import { Dave, DaveOp, type Davey } from "./dave.js";
import { samplesOf } from "./opus.js";

/** Close codes after which the voice server does not know the session anymore. */
const SESSION_LOST = new Set([4004, 4006, 4009, 4011]);
/** Close codes for when Discord ended the call, or is about to move it to another voice server. */
const ENDED = new Set([4014, 4021, 4022]);
/** Close codes that trying again cannot fix. */
const FATAL: Record<number, string> = {
  4001: "Discord did not understand the voice connection",
  4002: "Discord did not understand the voice connection",
  4012: "Discord rejected the voice protocol",
  4016: "Discord rejected the voice encryption",
  4017: "Discord requires end-to-end encryption in this channel",
  4020: "Discord did not understand the voice connection",
};

const JOIN_TIMEOUT = 20_000;
const HANDSHAKE_TIMEOUT = 10_000;
/** How long Discord may take to name the next voice server. */
const MOVE_TIMEOUT = 10_000;
const DISCOVERY_INTERVAL = 1_000;
/** Without this, routers forget the connection while the bot is silent. */
const KEEP_ALIVE_INTERVAL = 5_000;
/** Failed attempts in a row before the bot leaves the channel. */
const MAX_ATTEMPTS = 8;

const OPUS = 120;
const HEADER = 12;

export interface ConnectionOptions {
  channelId: string;
  muted: boolean;
  /** Whether Discord sends what other people say. */
  listen: boolean;
}

export interface ConnectionHandlers {
  /** The bot can send audio, for the first time or again. */
  ready(): void;
  /** The bot left for good. */
  left(reason: string, error?: Error): void;
  /** Someone else left the channel. */
  userLeft(userId: string): void;
  audio(userId: string, packet: Buffer, timestamp: number): void;
}

interface VoiceServer {
  token: string;
  endpoint: string;
}

type VoicePacket =
  | { op: 2; d: { ssrc: number; ip: string; port: number; modes: string[] } }
  | { op: 4; d: { mode: CipherMode; secret_key: number[]; dave_protocol_version?: number } }
  | { op: 5; d: { user_id?: string; ssrc: number } }
  | { op: 6 | 9; d: unknown }
  | { op: 8; d: { heartbeat_interval: number } }
  | { op: 11; d: { user_ids: string[] } }
  | { op: 13; d: { user_id: string } }
  | { op: 21 | 22 | 24; d: { transition_id: number; protocol_version: number; epoch: number } };

/** Keeps the bot in one voice channel: joining, encryption and reconnecting. */
export class Connection {
  readonly guildId: string;
  readonly #client: Client;
  readonly #options: ConnectionOptions;
  readonly #handlers: ConnectionHandlers;
  readonly #davey: Davey;
  #ended = false;
  /** Settles the promise returned by join(); undefined once settled. */
  #pending: { resolve(): void; reject(error: Error): void; timer: NodeJS.Timeout } | undefined;

  /** The two halves that Discord sends separately, and whether they are new. */
  #sessionId: string | undefined;
  #server: VoiceServer | undefined;
  #fresh = false;

  #ws: WebSocket | undefined;
  #udp: Socket | undefined;
  #cipher: Cipher | undefined;
  #dave: Dave | undefined;
  #ready = false;
  #seq = -1;
  #acked = true;
  #attempts = 0;
  #heartbeat: NodeJS.Timeout | undefined;
  #handshake: NodeJS.Timeout | undefined;
  #retry: NodeJS.Timeout | undefined;
  #discovery: NodeJS.Timeout | undefined;
  #keepAlive: NodeJS.Timeout | undefined;

  #ssrc = 0;
  #speaking = false;
  #sequence = 0;
  #timestamp = 0;
  /** Who else is in the channel. */
  readonly #others = new Set<string>();
  /** Whose audio has which number. */
  readonly #speakers = new Map<number, string>();

  constructor(client: Client, davey: Davey, guildId: string, options: ConnectionOptions, handlers: ConnectionHandlers) {
    this.#davey = davey;
    this.#client = client;
    this.guildId = guildId;
    this.#options = { ...options };
    this.#handlers = handlers;
  }

  get channelId(): string {
    return this.#options.channelId;
  }

  get ready(): boolean {
    return this.#ready;
  }

  /** Whether the audio is end-to-end encrypted. It is not while the bot is alone or on a stage. */
  get encrypted(): boolean {
    return this.#ready && Boolean(this.#dave?.active);
  }

  async join(): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        const missing = this.#server ? "the voice server did not answer. Does a firewall or VPN block UDP?" : "is it full, or is the Connect permission missing?";
        this.leave(new AypaError(`Could not join the voice channel: ${missing}`));
      }, JOIN_TIMEOUT);
      this.#pending = { resolve, reject, timer };
      try {
        this.#ask(this.channelId);
      } catch (error) {
        this.#end("Could not join", error as Error);
      }
    });
  }

  /** Moves the bot to another channel. Fails if it is not allowed in there. */
  async move(channelId: string): Promise<void> {
    await this.#client.setVoiceChannel(this.guildId, channelId, this.#flags);
  }

  /** Changes whether the bot is muted or listens. */
  update(options: Pick<Partial<ConnectionOptions>, "muted" | "listen">): void {
    Object.assign(this.#options, options);
    this.#ask(this.channelId);
  }

  get #flags(): { muted: boolean; deaf: boolean } {
    return { muted: this.#options.muted, deaf: !this.#options.listen };
  }

  leave(error?: Error): void {
    if (this.#ended) return;
    try {
      this.#ask(null);
    } catch {
      // Without a connection to Discord, the bot is not in the channel anymore.
    }
    this.#end("The bot left the channel", error);
  }

  /** The bot's own voice state changed. */
  state({ channel_id: channelId, session_id: sessionId }: RawVoiceState): void {
    if (this.#ended) return;
    if (!channelId) {
      // While joining, this can still be about the last time.
      if (!this.#pending) this.#end("The bot was disconnected from the channel");
      return;
    }
    this.#options.channelId = channelId;
    if (sessionId !== this.#sessionId) {
      this.#sessionId = sessionId;
      this.#fresh = true;
    }
    this.#openFresh();
  }

  /** Discord chose a voice server, or changed it. */
  server({ token, endpoint }: GatewayEvents["VOICE_SERVER_UPDATE"]): void {
    if (this.#ended) return;
    // The next one follows as soon as there is a server that works.
    this.#server = endpoint ? { token, endpoint } : undefined;
    this.#fresh = true;
    if (endpoint) this.#openFresh();
    else this.#detach();
  }

  /** The bot logged in to Discord again, which has forgotten that it was in the channel. */
  rejoin(): void {
    if (this.#ended) return;
    this.#detach();
    this.#sessionId = undefined;
    this.#server = undefined;
    this.#again(() => this.#ask(this.channelId));
  }

  /** Sends one Opus packet. Drops it if there is no connection. */
  send(packet: Buffer): void {
    if (!this.#ready) return;
    const encrypted = this.#dave!.encrypt(packet);
    if (!encrypted) return;
    if (!this.#speaking) this.#speak(true);
    const header = Buffer.alloc(HEADER);
    header[0] = 0x80;
    header[1] = OPUS;
    header.writeUInt16BE((this.#sequence = (this.#sequence + 1) & 0xffff), 2);
    header.writeUInt32BE(this.#timestamp, 4);
    header.writeUInt32BE(this.#ssrc, 8);
    this.#timestamp = (this.#timestamp + samplesOf(packet)) >>> 0;
    this.#udp!.send(this.#cipher!.encrypt(header, encrypted));
  }

  /** Turns off the green ring around the bot's picture. */
  quiet(): void {
    if (this.#speaking) this.#speak(false);
  }

  #speak(speaking: boolean): void {
    this.#speaking = speaking;
    this.#json(5, { speaking: Number(speaking), delay: 0, ssrc: this.#ssrc });
  }

  #ask(channelId: string | null): void {
    this.#client.sendVoiceState(this.guildId, channelId, this.#flags);
  }

  #end(reason: string, error?: Error): void {
    if (this.#ended) return;
    this.#ended = true;
    this.#detach();
    const pending = this.#pending;
    this.#pending = undefined;
    clearTimeout(pending?.timer);
    pending?.reject(error ?? new AypaError(reason));
    // join() has already reported the error.
    this.#handlers.left(reason, pending ? undefined : error);
  }

  /** Drops the connection to the voice server and every timer that belongs to it. */
  #detach({ resumable = false }: { resumable?: boolean } = {}): void {
    clearTimeout(this.#heartbeat);
    clearTimeout(this.#handshake);
    clearTimeout(this.#retry);
    this.#ready = false;
    this.#speaking = false;
    const ws = this.#ws;
    this.#ws = undefined;
    ws?.close(resumable ? 4000 : 1000);
    if (resumable) return;
    clearInterval(this.#discovery);
    clearInterval(this.#keepAlive);
    this.#udp?.close();
    this.#udp = undefined;
    this.#cipher = undefined;
    this.#dave = undefined;
    this.#seq = -1;
    this.#others.clear();
    this.#speakers.clear();
  }

  /** Waits longer after every failure, and leaves the channel after too many. */
  #again(action: () => void): void {
    clearTimeout(this.#retry);
    if (this.#attempts >= MAX_ATTEMPTS) {
      this.leave(new AypaError("The voice connection was lost and could not be restored"));
      return;
    }
    const delay = this.#attempts ? Math.min(1000 * 2 ** this.#attempts, 30_000) * (0.5 + Math.random() / 2) : 0;
    this.#attempts++;
    this.#retry = setTimeout(() => {
      try {
        action();
        // If nothing comes of it, this tries again.
        this.#expect(() => this.rejoin());
      } catch {
        this.#again(action);
      }
    }, delay);
  }

  #expect(otherwise: () => void, time = HANDSHAKE_TIMEOUT): void {
    clearTimeout(this.#handshake);
    this.#handshake = setTimeout(otherwise, time);
  }

  /** Connects once both halves are there and at least one is new. */
  #openFresh(): void {
    if (!this.#fresh || !this.#sessionId || !this.#server) return;
    this.#fresh = false;
    this.#detach();
    this.#open(false);
  }

  #open(resume: boolean): void {
    const { endpoint, token } = this.#server!;
    const common = { server_id: this.guildId, session_id: this.#sessionId, token };
    const ws = new WebSocket(`wss://${endpoint}/?v=8`);
    ws.binaryType = "arraybuffer";
    this.#ws = ws;
    this.#acked = true;
    this.#expect(() => this.#closed(0));
    ws.onopen = () => {
      if (ws !== this.#ws) return;
      if (resume) this.#json(7, { ...common, seq_ack: this.#seq });
      else this.#json(0, { ...common, user_id: this.#client.user.id, max_dave_protocol_version: this.#davey.DAVE_PROTOCOL_VERSION });
    };
    ws.onmessage = ({ data }: { data: unknown }) => {
      if (ws !== this.#ws) return;
      try {
        if (typeof data === "string") this.#receive(JSON.parse(data) as VoicePacket & { seq?: number });
        else this.#receiveBinary(Buffer.from(data as ArrayBuffer));
      } catch (error) {
        this.leave(new AypaError(`The voice connection failed: ${(error as Error).message}`, { cause: error }));
      }
    };
    ws.onclose = ({ code }) => {
      if (ws === this.#ws) this.#closed(code);
    };
    // A close event always follows and is handled above.
    ws.onerror = () => {};
  }

  #closed(code: number): void {
    const fatal = FATAL[code];
    if (fatal) {
      this.leave(new AypaError(`${fatal} (${code})`));
    } else if (ENDED.has(code)) {
      this.#detach();
      // A new voice server or the news that the bot is out arrives over the main connection.
      this.#expect(() => this.leave(), MOVE_TIMEOUT);
    } else if (SESSION_LOST.has(code) || !this.#cipher) {
      this.rejoin();
    } else {
      this.#detach({ resumable: true });
      this.#again(() => this.#open(true));
    }
  }

  #json(op: number, d: unknown): void {
    if (this.#ws?.readyState === WebSocket.OPEN) this.#ws.send(JSON.stringify({ op, d }));
  }

  #binary(op: number, data: Buffer): void {
    if (this.#ws?.readyState === WebSocket.OPEN) this.#ws.send(Buffer.concat([Buffer.of(op), data]));
  }

  #receiveBinary(message: Buffer): void {
    this.#seq = message.readUInt16BE();
    this.#dave?.binary(message.readUInt8(2), message.subarray(3));
  }

  #receive(packet: VoicePacket & { seq?: number }): void {
    if (packet.seq !== undefined) this.#seq = packet.seq;
    switch (packet.op) {
      case 2:
        this.#discover(packet.d);
        break;
      case 4: {
        const { mode, secret_key: key, dave_protocol_version: version = 0 } = packet.d;
        this.#cipher = createCipher(mode, Buffer.from(key));
        this.#dave = new Dave(this.#davey, version, this.#client.user.id, this.channelId, this.#others, {
          json: (op, d) => this.#json(op, d),
          binary: (op, data) => this.#binary(op, data),
        });
        this.#connected();
        break;
      }
      case 5:
        if (packet.d.user_id) this.#speakers.set(packet.d.ssrc, packet.d.user_id);
        break;
      case 6:
        this.#acked = true;
        break;
      case 8:
        this.#startHeartbeat(packet.d.heartbeat_interval);
        break;
      case 9:
        this.#connected();
        break;
      case 11:
        for (const id of packet.d.user_ids) this.#others.add(id);
        break;
      case 13: {
        const { user_id: userId } = packet.d;
        this.#others.delete(userId);
        for (const [ssrc, id] of this.#speakers) if (id === userId) this.#speakers.delete(ssrc);
        this.#handlers.userLeft(userId);
        break;
      }
      case DaveOp.prepareTransition:
      case DaveOp.executeTransition:
      case DaveOp.prepareEpoch:
        this.#dave?.json(packet.op, packet.d);
        break;
    }
  }

  #connected(): void {
    clearTimeout(this.#handshake);
    this.#attempts = 0;
    this.#ready = true;
    const pending = this.#pending;
    this.#pending = undefined;
    clearTimeout(pending?.timer);
    pending?.resolve();
    this.#handlers.ready();
  }

  #startHeartbeat(interval: number): void {
    clearTimeout(this.#heartbeat);
    const beat = () => {
      if (!this.#acked) {
        this.#closed(0);
        return;
      }
      this.#acked = false;
      this.#json(3, { t: Date.now(), seq_ack: this.#seq });
      this.#heartbeat = setTimeout(beat, interval);
    };
    this.#heartbeat = setTimeout(beat, interval * Math.random());
  }

  /** Opens the connection for the audio, and asks the voice server how it sees the bot's address. */
  #discover({ ssrc, ip, port, modes }: { ssrc: number; ip: string; port: number; modes: string[] }): void {
    const mode = chooseMode(modes);
    if (!mode) throw new AypaError(`Discord offers no encryption that Aypa knows: ${modes.join(", ")}`);
    this.#ssrc = ssrc;
    this.#sequence = Math.floor(Math.random() * 2 ** 16);
    this.#timestamp = Math.floor(Math.random() * 2 ** 32);
    const udp = createSocket(ip.includes(":") ? "udp6" : "udp4");
    this.#udp = udp;
    // The WebSocket connection notices when the network is gone.
    udp.on("error", () => {});
    udp.on("message", (message) => {
      if (udp !== this.#udp) return;
      if (this.#cipher) this.#hear(message);
      else if (message.length >= 74 && message.readUInt16BE() === 2) {
        clearInterval(this.#discovery);
        const address = message.toString("utf8", 8, message.indexOf(0, 8));
        this.#json(1, { protocol: "udp", data: { address, port: message.readUInt16BE(72), mode } });
      }
    });
    const request = Buffer.alloc(74);
    request.writeUInt16BE(1);
    request.writeUInt16BE(70, 2);
    request.writeUInt32BE(ssrc, 4);
    udp.connect(port, ip, () => {
      if (udp !== this.#udp) return;
      udp.send(request);
      this.#discovery = setInterval(() => udp.send(request), DISCOVERY_INTERVAL);
      this.#keepAlive = setInterval(() => {
        if (this.#cipher) udp.send(Buffer.alloc(8));
      }, KEEP_ALIVE_INTERVAL);
    });
  }

  /** Reads a packet with someone's voice. */
  #hear(message: Buffer): void {
    if (message.length < HEADER || (message[1]! & 127) !== OPUS || message[0]! >> 6 !== 2) return;
    const userId = this.#speakers.get(message.readUInt32BE(8));
    if (!userId) return;
    const extended = message[0]! & 0x10;
    // The start of the extension is readable, and the rest of it encrypted.
    const size = HEADER + (message[0]! & 15) * 4 + (extended ? 4 : 0);
    let packet: Buffer;
    try {
      packet = this.#cipher!.decrypt(message.subarray(0, size), message.subarray(size));
    } catch {
      return;
    }
    if (message[0]! & 0x20) packet = packet.subarray(0, packet.length - packet.at(-1)!);
    if (extended) packet = packet.subarray(message.readUInt16BE(size - 2) * 4);
    const voice = this.#dave!.decrypt(userId, packet);
    if (voice?.length) this.#handlers.audio(userId, voice, message.readUInt32BE(4));
  }
}
