import { AypaError } from "../errors.js";
import type { FileUpload } from "../rest/rest.js";

/** Discord's sample rate for Opus. */
const RATE = 48_000;
/** Where a page of an Ogg file says how many samples came before its end. */
const POSITION = 6;
/** What Discord allows in the picture of the sound. */
const MAX_POINTS = 256;

/** Audio that people play in the chat, like one recorded with the microphone button. */
export interface VoiceMessage {
  /** An OGG file with Opus audio, which plays everywhere. MP3 needs `seconds`, and some apps may not play it. */
  data: Uint8Array;
  /** How long it is. Default: what the file says. */
  seconds?: number;
  /** How loud it is over time, from 0 to 1, with up to 256 numbers. Only for the picture. Default: a flat line. */
  loudness?: readonly number[];
}

/** The file and what Discord wants to know about it. */
export function voiceMessageParts({ data, seconds, loudness = [0.3] }: VoiceMessage): { file: FileUpload; attachment: object } {
  const bytes = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  const isOgg = bytes.subarray(0, 4).toString("latin1") === "OggS";
  if (!isOgg && !(bytes[0] === 0xff || bytes.subarray(0, 3).toString("latin1") === "ID3")) {
    throw new AypaError("A voice message has to be an OGG or MP3 file");
  }
  const duration = seconds ?? opusSeconds(bytes);
  if (duration === undefined || !(duration >= 0)) throw new AypaError("Say how long the voice message is, with `seconds`. Aypa only knows it for OGG files with Opus audio");
  if (!loudness.length || loudness.length > MAX_POINTS || loudness.some((point) => !(point >= 0 && point <= 1))) {
    throw new AypaError(`"loudness" has to be 1 to ${MAX_POINTS} numbers from 0 to 1`);
  }
  const [name, type] = isOgg ? ["voice-message.ogg", "audio/ogg"] : ["voice-message.mp3", "audio/mpeg"];
  return {
    file: { name, data: new Blob([data as Uint8Array<ArrayBuffer>], { type }) },
    attachment: { id: 0, filename: name, duration_secs: duration, waveform: Buffer.from(loudness.map((point) => Math.round(point * 255))).toString("base64") },
  };
}

/** From the position in the last page of an Ogg file. Undefined for other audio. */
function opusSeconds(bytes: Buffer): number | undefined {
  const head = bytes.subarray(0, 64).indexOf("OpusHead");
  const last = bytes.lastIndexOf("OggS");
  if (head < 0 || last < 0 || bytes.length < last + POSITION + 8) return undefined;
  const skipped = bytes.readUInt16LE(head + 10);
  return Math.max(0, Number(bytes.readBigUInt64LE(last + POSITION)) - skipped) / RATE;
}
