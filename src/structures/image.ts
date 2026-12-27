import { AypaError } from "../errors.js";

/** Turns an image into the format Discord takes for avatars, emojis and covers. */
export function imageData(image: Uint8Array): string {
  const type = ({ 0x89: "png", 0xff: "jpeg", 0x47: "gif", 0x52: "webp" } as Record<number, string>)[image[0] ?? 0];
  if (!type) throw new AypaError("The image has to be a PNG, JPEG, GIF or WebP file");
  return `data:image/${type};base64,${Buffer.from(image).toString("base64")}`;
}
