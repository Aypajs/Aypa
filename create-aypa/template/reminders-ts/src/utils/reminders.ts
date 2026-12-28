import type { Client } from "aypa";
import { later } from "aypa/storage";

interface Reminder {
  userId: string;
  channelId: string;
  text: string;
}

/** Everything that waits is saved in the data folder, so it also happens after a restart. */
export const reminder = later({
  name: "reminder",
  async run(client: Client, { userId, channelId, text }: Reminder) {
    await client.sendMessage(channelId, {
      content: `<@${userId}> Reminder: ${text}`,
      // The text could mention others.
      allowedMentions: { users: [userId] },
    });
  },
});

/** Those of one person, the next one first. */
export function remindersOf(userId: string) {
  return reminder.list().filter(({ data }) => data.userId === userId);
}
