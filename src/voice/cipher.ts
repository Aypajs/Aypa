import { createCipheriv, createDecipheriv } from "node:crypto";

/** Encrypts what goes to Discord's voice server, and decrypts what comes from it. */
export interface Cipher {
  /** `header` stays readable, but cannot be changed on the way. */
  encrypt(header: Buffer, data: Buffer): Buffer;
  /** Throws if the packet was changed or is not for this key. */
  decrypt(header: Buffer, data: Buffer): Buffer;
}

const TAG = 16;
/** Every packet ends with the number that makes its nonce unique. */
const COUNTER = 4;

/** Node.js has the first one built in, but Discord does not offer it everywhere. */
const MODES = {
  aead_aes256_gcm_rtpsize: { algorithm: "aes-256-gcm", nonce: 12, prepare: (key: Buffer, nonce: Buffer) => ({ key, nonce }) },
  aead_xchacha20_poly1305_rtpsize: { algorithm: "chacha20-poly1305", nonce: 24, prepare: extendNonce },
} as const;

export type CipherMode = keyof typeof MODES;

/** The best mode of those that the voice server offers. */
export function chooseMode(offered: readonly string[]): CipherMode | undefined {
  return (Object.keys(MODES) as CipherMode[]).find((mode) => offered.includes(mode));
}

export function createCipher(mode: CipherMode, secret: Buffer): Cipher {
  const { algorithm, nonce: size, prepare } = MODES[mode];
  // Both work the same way, but Node.js has separate types for each.
  const type = algorithm as "chacha20-poly1305";
  const options = { authTagLength: TAG };
  let counter = 0;
  return {
    encrypt(header, data) {
      counter = (counter + 1) >>> 0;
      const full = Buffer.alloc(size);
      full.writeUInt32BE(counter);
      const { key, nonce } = prepare(secret, full);
      const cipher = createCipheriv(type, key, nonce, options);
      cipher.setAAD(header, { plaintextLength: data.length });
      return Buffer.concat([header, cipher.update(data), cipher.final(), cipher.getAuthTag(), full.subarray(0, COUNTER)]);
    },
    decrypt(header, data) {
      const end = data.length - COUNTER - TAG;
      if (end < 0) throw new RangeError("The packet is too short");
      const full = Buffer.alloc(size);
      data.copy(full, 0, data.length - COUNTER);
      const { key, nonce } = prepare(secret, full);
      const decipher = createDecipheriv(type, key, nonce, options);
      decipher.setAAD(header, { plaintextLength: end });
      decipher.setAuthTag(data.subarray(end, end + TAG));
      return Buffer.concat([decipher.update(data.subarray(0, end)), decipher.final()]);
    },
  };
}

/** "expand 32-byte k", which every ChaCha20 block starts with. */
const CONSTANTS = [0x61707865, 0x3320646e, 0x79622d32, 0x6b206574];

/**
 * XChaCha20 is ChaCha20 with a key made from the first 16 bytes of the longer nonce. Node.js only has
 * ChaCha20, but the key (HChaCha20) is one of its blocks without the last step, which can be undone.
 */
function extendNonce(secret: Buffer, full: Buffer): { key: Buffer; nonce: Buffer } {
  const start = full.subarray(0, 16);
  const block = createCipheriv("chacha20", secret, start).update(Buffer.alloc(64));
  const key = Buffer.alloc(32);
  for (let i = 0; i < 4; i++) {
    key.writeUInt32LE((block.readUInt32LE(i * 4) - CONSTANTS[i]!) >>> 0, i * 4);
    key.writeUInt32LE((block.readUInt32LE(48 + i * 4) - start.readUInt32LE(i * 4)) >>> 0, 16 + i * 4);
  }
  return { key, nonce: Buffer.concat([Buffer.alloc(4), full.subarray(16)]) };
}
