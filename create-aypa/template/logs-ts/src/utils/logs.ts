import type { Client, RawEmbed } from "aypa";
import { storage } from "aypa/storage";

/** The log channel of each server, saved in the data folder: logs.get(guildId) */
export const logs = storage("logs", { channelId: "" });

/** What waits until the message before it was sent, by channel. If many messages are deleted at once, they share a few. */
const waiting = new Map<string, RawEmbed[]>();

/** Writes to the log channel, if the server has one. Mentions in embeds notify nobody. */
export async function writeLog(client: Client, guildId: string, embed: RawEmbed): Promise<void> {
  const { channelId } = logs.get(guildId);
  if (!channelId) return;
  const entry = { ...embed, timestamp: new Date().toISOString() };
  const queue = waiting.get(channelId);
  if (queue) {
    queue.push(entry);
    return;
  }
  const own = [entry];
  waiting.set(channelId, own);
  try {
    while (own.length) {
      // Discord allows 10 embeds and 6000 characters in a message.
      let count = 1;
      while (count < Math.min(own.length, 10) && JSON.stringify(own.slice(0, count + 1)).length <= 6000) count++;
      await client.sendMessage(channelId, { embeds: own.splice(0, count) });
    }
  } finally {
    waiting.delete(channelId);
  }
}
