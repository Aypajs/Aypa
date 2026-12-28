import type { Channel, ComponentInteraction, FormInteraction, User } from "aypa";

/** Starts with the person's name, to find their ticket again. Discord allows 100 characters. */
export function ticketName(user: User, topic: string): string {
  return `${user.username}: ${topic}`.slice(0, 100);
}

/** The open ticket of the person who clicked, if there is one in this channel. */
export function findTicket({ client, channelId, user }: ComponentInteraction | FormInteraction): Channel | undefined {
  return [...client.channels.values()].find(
    (channel) =>
      channel.parentId === channelId &&
      channel.ownerId === client.user.id &&
      !channel.archived &&
      channel.name.startsWith(ticketName(user, "")),
  );
}

/** Writes to the log channel, if the team wants one. */
export async function writeLog({ client }: ComponentInteraction | FormInteraction, logId: string, text: string): Promise<void> {
  // Without any notifications.
  if (logId) await client.sendMessage(logId, { content: text, allowedMentions: { users: [], roles: [] } });
}
