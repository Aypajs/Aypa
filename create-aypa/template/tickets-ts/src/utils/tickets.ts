import type { Channel, ComponentInteraction, FileUpload, FormInteraction, Message, User } from "aypa";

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
export async function writeLog({ client }: ComponentInteraction | FormInteraction, logId: string, text: string, files: FileUpload[] = []): Promise<void> {
  // Without any notifications.
  if (logId) await client.sendMessage(logId, { content: text, files, allowedMentions: { users: [], roles: [] } });
}

/** Everything that was written in a ticket, as a text file. */
export async function copyOf(thread: Channel): Promise<FileUpload> {
  const messages: Message[] = [];
  for (let page: Message[] | undefined; !page || page.length === 100; ) {
    const last = messages.at(-1);
    page = await thread.fetchMessages({ limit: 100, ...(last && { before: last.id }) });
    messages.push(...page);
  }
  // Without what Discord writes itself, such as who was added. 19 is a reply.
  const written = messages.reverse().filter(({ raw }) => raw.type === 0 || raw.type === 19);
  const lines = written.map(({ createdAt, author, content, attachments }) => {
    const files = attachments.map(({ filename, url }) => `\n  File: ${filename} ${url}`).join("");
    return `[${createdAt.toISOString().slice(0, 16).replace("T", " ")}] ${author.tag}: ${content || (files ? "" : "(no text)")}${files}`;
  });
  const isHidden = written.some(({ author, content, attachments, raw }) => !author.bot && !content && !attachments.length && !raw.sticker_items?.length);
  if (isHidden) lines.unshift("The texts of members are missing. Turn on the Message Content Intent on the Bot page of https://discord.com/developers/applications\n");
  return { name: `${thread.name.replace(/[^\p{L}\p{N}]+/gu, "-")}.txt`, data: `${thread.name} (times are in UTC)\n\n${lines.join("\n")}\n` };
}
