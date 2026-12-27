const DISCORD_EPOCH = 1420070400000n;

/** When something was created, which is part of its ID. */
export function createdAt(id: string): Date {
  return new Date(Number((BigInt(id) >> 22n) + DISCORD_EPOCH));
}
