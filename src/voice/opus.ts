import type { Readable } from "node:stream";
import { AypaError } from "../errors.js";

/** Discord's sample rate. All positions and lengths are counted in these samples. */
export const RATE = 48_000;
/** 20 milliseconds of silence. */
export const SILENCE = Buffer.from([0xf8, 0xff, 0xfe]);
export const SILENCE_SAMPLES = 960;

const HEAD = Buffer.from("OpusHead");
const TAGS = Buffer.from("OpusTags");
const PAGE = Buffer.from("OggS");
const PAGE_HEADER = 27;

/** How many samples an Opus packet has, from its first bytes. */
export function samplesOf(packet: Buffer): number {
  const [first = 0, second = 0] = packet;
  const config = first >> 3;
  const size =
    config < 12 ? [480, 960, 1920, 2880][config & 3]! : config < 16 ? [480, 960][config & 1]! : [120, 240, 480, 960][config & 3]!;
  const frames = [1, 2, 2, second & 63][first & 3]!;
  return size * frames;
}

/** Whether this is the start of an Ogg file with Opus audio, which needs no conversion. */
export function isOggOpus(start: Buffer): boolean {
  return start.subarray(0, 4).equals(PAGE) && start.subarray(0, 64).includes(HEAD);
}

/** Takes the Opus packets out of an Ogg stream. */
export async function* readOgg(stream: Readable): AsyncGenerator<Buffer> {
  let data: Buffer = Buffer.alloc(0);
  let unfinished: Buffer[] = [];
  for await (const chunk of stream) {
    data = data.length ? Buffer.concat([data, chunk as Buffer]) : (chunk as Buffer);
    while (data.length >= PAGE_HEADER) {
      if (!data.subarray(0, 4).equals(PAGE)) throw new AypaError("The audio is damaged");
      const count = data[26]!;
      const start = PAGE_HEADER + count;
      if (data.length < start) break;
      const sizes = data.subarray(PAGE_HEADER, start);
      const end = sizes.reduce((sum, size) => sum + size, start);
      if (data.length < end) break;
      // A packet from the last page only goes on if this one says so.
      if (!(data[5]! & 1)) unfinished = [];
      let at = start;
      for (const size of sizes) {
        unfinished.push(data.subarray(at, at + size));
        at += size;
        // A piece of 255 bytes means that the packet goes on.
        if (size === 255) continue;
        const packet = unfinished.length === 1 ? unfinished[0]! : Buffer.concat(unfinished);
        unfinished = [];
        const start = packet.subarray(0, 8);
        if (packet.length && !start.equals(HEAD) && !start.equals(TAGS)) yield packet;
      }
      data = data.subarray(end);
    }
  }
}

/** Puts Opus packets into an Ogg stream, so that audio players can open it. */
export class OggWriter {
  readonly #serial = Math.floor(Math.random() * 2 ** 32);
  #page = 0;
  #samples = 0;

  /** What a file starts with. */
  head(): Buffer {
    const head = Buffer.alloc(19);
    HEAD.copy(head);
    head[8] = 1;
    head[9] = 2;
    head.writeUInt32LE(RATE, 12);
    const vendor = Buffer.from("aypa");
    const tags = Buffer.alloc(16 + vendor.length);
    TAGS.copy(tags);
    tags.writeUInt32LE(vendor.length, 8);
    vendor.copy(tags, 12);
    return Buffer.concat([this.#write(head, 2), this.#write(tags, 0)]);
  }

  packet(packet: Buffer): Buffer {
    this.#samples += samplesOf(packet);
    return this.#write(packet, 0);
  }

  /** What a file ends with. */
  end(): Buffer {
    return this.#write(Buffer.alloc(0), 4);
  }

  #write(packet: Buffer, flags: number): Buffer {
    // The last page has no packet at all, because players do not accept an empty one.
    const sizes = packet.length ? Math.floor(packet.length / 255) + 1 : 0;
    const start = PAGE_HEADER + sizes;
    const page = Buffer.alloc(start + packet.length);
    PAGE.copy(page);
    page[5] = flags;
    page.writeBigUInt64LE(BigInt(this.#samples), 6);
    page.writeUInt32LE(this.#serial, 14);
    page.writeUInt32LE(this.#page++, 18);
    page[26] = sizes;
    if (sizes) page.fill(255, PAGE_HEADER, start - 1)[start - 1] = packet.length % 255;
    packet.copy(page, start);
    page.writeUInt32LE(checksum(page), 22);
    return page;
  }
}

const CHECKSUMS = Uint32Array.from({ length: 256 }, (_, i) => {
  let value = i << 24;
  for (let bit = 0; bit < 8; bit++) value = value & 0x80000000 ? (value << 1) ^ 0x04c11db7 : value << 1;
  return value;
});

function checksum(data: Buffer): number {
  let sum = 0;
  for (const byte of data) sum = (sum << 8) ^ CHECKSUMS[((sum >>> 24) ^ byte) & 255]!;
  return sum >>> 0;
}
