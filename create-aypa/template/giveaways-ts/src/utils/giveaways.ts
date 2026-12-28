import { randomInt } from "node:crypto";
import { button, type Client, row, time } from "aypa";
import { later, storage } from "aypa/storage";

/** How long to keep giveaways that are over, in milliseconds. Until then, you can draw again. */
const KEEP = 30 * 86_400_000;

const NEW = {
  channelId: "",
  messageId: "",
  prize: "",
  winners: 1,
  endsAt: 0,
  winnerIds: [] as string[],
  /** Whether the winners are known. */
  drawn: false,
  /** Whether everyone was told. */
  done: false,
};
type Giveaway = typeof NEW;

/** Saved in the data folder: giveaways.get([guildId, giveawayId]) */
export const giveaways = storage("giveaways", NEW);
/** Who takes part: entries.has([giveawayId, userId]) */
export const entries = storage("giveaway-entries", { joined: false });

/** Draws the winners on time. If the bot was off, right after the start. */
export const ending = later({
  name: "giveaway",
  run: (client: Client, { guildId, id }: { guildId: string; id: string }) => finish(client, guildId, id),
});

/** Picks people at random. Nobody has a better chance than others. */
export function draw(id: string, count: number, without: readonly string[] = []): string[] {
  const people = entries.list({ within: id }).map(({ ids }) => ids[1] ?? "").filter((userId) => !without.includes(userId));
  const winners: string[] = [];
  while (winners.length < count && people.length) winners.push(...people.splice(randomInt(people.length), 1));
  return winners;
}

/** A giveaway of this server. People can type anything as its ID, so it may not exist. */
export function find(guildId: string, id: string): Giveaway | undefined {
  return giveaways.list({ within: guildId }).find(({ ids }) => ids[1] === id)?.value;
}

/** Those that are ending right now, so that nobody hears about it twice. */
const finishing = new Set<string>();

/** Draws the winners and tells everyone. */
export async function finish(client: Client, guildId: string, id: string): Promise<void> {
  if (finishing.has(id)) return;
  finishing.add(id);
  try {
    await finishOnce(client, guildId, id);
  } finally {
    finishing.delete(id);
  }
}

async function finishOnce(client: Client, guildId: string, id: string): Promise<void> {
  const key = [guildId, id];
  let giveaway = giveaways.get(key);
  if (!giveaway.channelId || giveaway.done) return;
  // Saved first, so that the winners stay the same if the bot stops before it could tell anyone.
  if (!giveaway.drawn) giveaway = giveaways.set(key, { winnerIds: draw(id, giveaway.winners), drawn: true });
  // Someone may have deleted the message.
  await client.editMessage(giveaway.channelId, giveaway.messageId, giveawayMessage(id, giveaway)).catch(() => {});
  await announce(client, guildId, giveaway, giveaway.winnerIds);
  giveaways.set(key, { done: true });
}

export async function announce(client: Client, guildId: string, { channelId, messageId, prize }: Giveaway, winnerIds: string[]): Promise<void> {
  const link = `https://discord.com/channels/${guildId}/${channelId}/${messageId}`;
  await client.sendMessage(channelId, {
    content: winnerIds.length ? `🎉 ${mention(winnerIds)} won **${prize}**! ${link}` : `Nobody took part in the giveaway of **${prize}**. ${link}`,
    allowedMentions: { users: winnerIds, roles: [] },
  });
}

export function giveawayMessage(id: string, { prize, winners, endsAt, winnerIds, drawn }: Giveaway) {
  const people = entries.list({ within: id }).length;
  return {
    content: `🎉 **${prize}**\n${drawn ? `Winners: ${mention(winnerIds) || "nobody"}` : `Ends ${time(endsAt, "relative")}. Winners: ${winners}`}`,
    components: [row(button({ id: `giveaway:join:${id}`, label: `Take part (${people})`, style: "primary", disabled: drawn }))],
    allowedMentions: { users: [], roles: [] },
  };
}

/** Suggestions for the giveaways of a server. */
export function suggest(guildId: string | null, text: string, done: boolean) {
  return giveaways
    .list({ within: guildId ?? "none", sortBy: "endsAt" })
    .filter(({ value }) => value.done === done && value.prize.toLowerCase().includes(text.toLowerCase()))
    .slice(0, 25)
    .map(({ ids, value }) => ({ name: value.prize.slice(0, 100), value: ids[1] ?? "" }));
}

/** Makes room by forgetting what was over long ago. */
export function forgetOld(): void {
  for (const { ids, value } of giveaways.list()) {
    if (value.endsAt > Date.now() - KEEP) continue;
    for (const entry of entries.list({ within: ids[1] ?? "none" })) entries.delete(entry.ids);
    giveaways.delete(ids);
  }
}

function mention(userIds: string[]): string {
  return userIds.map((id) => `<@${id}>`).join(", ");
}
