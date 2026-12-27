const DISCORD_EPOCH = 1420070400000n;

/** When something was created, which is part of its ID. */
export function createdAt(id: string): Date {
  return new Date(Number((BigInt(id) >> 22n) + DISCORD_EPOCH));
}

/** An ID for something that is about to be created. The index keeps several of them apart. */
export function newSnowflake(index = 0): string {
  return String(((BigInt(Date.now()) - DISCORD_EPOCH) << 22n) + BigInt(index));
}
