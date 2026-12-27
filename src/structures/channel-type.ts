import { AypaError } from "../errors.js";

/** The kinds of channels, with Discord's numbers. */
const TYPES = {
  text: 0,
  dm: 1,
  voice: 2,
  groupDM: 3,
  category: 4,
  announcement: 5,
  announcementThread: 10,
  publicThread: 11,
  privateThread: 12,
  stage: 13,
  forum: 15,
  media: 16,
} as const;

/** The kind of a channel. */
export type ChannelType = keyof typeof TYPES;

const NAMES = new Map<number, ChannelType>(Object.entries(TYPES).map(([name, type]) => [type, name as ChannelType]));

export function channelTypeName(type: number): ChannelType | null {
  return NAMES.get(type) ?? null;
}

export function channelTypeNumber(name: ChannelType): number {
  if (!Object.hasOwn(TYPES, name)) {
    throw new AypaError(`Unknown channel type "${name}". Valid types: ${Object.keys(TYPES).join(", ")}`);
  }
  return TYPES[name];
}
