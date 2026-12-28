import { createInflate, type Inflate } from "node:zlib";

/** Ends every packet in the stream, but not every WebSocket message has to be a whole packet. */
const PACKET_END = Buffer.from([0x00, 0x00, 0xff, 0xff]);

/** Unpacks everything Discord sends over one connection, which is a single stream of compressed data. */
export class Inflater {
  /** All output of a packet has to fit in, because it is only read once the packet is complete. */
  readonly #stream: Inflate = createInflate({ chunkSize: 65_536, readableHighWaterMark: Number.MAX_SAFE_INTEGER } as object);
  readonly #onPacket: (text: string) => void;

  constructor(onPacket: (text: string) => void, onError: () => void) {
    this.#onPacket = onPacket;
    this.#stream.on("error", onError);
  }

  write(message: ArrayBuffer): void {
    const data = Buffer.from(message);
    const complete = data.subarray(-4).equals(PACKET_END);
    this.#stream.write(data, (error) => {
      if (error || !complete) return;
      const packet = this.#stream.read() as Buffer | null;
      if (packet) this.#onPacket(packet.toString());
    });
  }

  close(): void {
    this.#stream.destroy();
  }
}
