interface Placed {
  id: string;
  position: number;
}

/**
 * The new positions of roles or channels after a move, without those that keep theirs. Positions can
 * have gaps or repeat. Gaps stay, so that things the bot may not be allowed to touch keep their place.
 */
export function positionsBody(order: readonly Placed[], positions: readonly number[]): Placed[] {
  let last = -1;
  const slots = [...positions].sort((a, b) => a - b).map((position) => (last = Math.max(position, last + 1)));
  return order.flatMap(({ id, position }, i) => {
    // Something that comes from another category goes on top of the positions that are in use.
    const slot = slots[i] ?? last + 1;
    return position === slot ? [] : [{ id, position: slot }];
  });
}
