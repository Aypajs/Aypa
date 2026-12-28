import type { Client, RawEmbed } from "aypa";
import { storage } from "aypa/storage";

/** The log channel of each server, saved in the data folder: logs.get(guildId) */
export const logs = storage("logs", { channelId: "" });

/** Writes to the log channel, if the server has one. Mentions in embeds notify nobody. */
export async function writeLog(client: Client, guildId: string, embed: RawEmbed): Promise<void> {
  const { channelId } = logs.get(guildId);
  if (channelId) await client.sendMessage(channelId, { embeds: [{ ...embed, timestamp: new Date().toISOString() }] });
}
