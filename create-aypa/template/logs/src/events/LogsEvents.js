import { event, time } from "aypa";
import { logs, writeLog } from "../utils/logs.js";

// The bot only knows what messages said that it saw since its last start, up to the number in src/client.
export default [
  event({
    name: "messageDelete",
    async run(client, { guildId, channelId, message }) {
      if (!guildId || message?.author.bot || channelId === logs.get(guildId).channelId) return;
      const files = message?.attachments.map(({ filename }) => filename).join(", ");
      await writeLog(client, guildId, {
        title: "Message deleted",
        description: message ? message.content : "It is not known what it said, because it is too old.",
        fields: [
          { name: "Channel", value: `<#${channelId}>`, inline: true },
          { name: "From", value: message ? `${message.author}` : "Unknown", inline: true },
          ...(files ? [{ name: "Files", value: files.slice(0, 1000) }] : []),
        ],
      });
    },
  }),

  event({
    name: "messageUpdate",
    async run(client, message, old) {
      // Discord also sends this when it adds the preview of a link.
      if (!message.guildId || !old || old.content === message.content || message.author.bot) return;
      await writeLog(client, message.guildId, {
        title: "Message edited",
        url: `https://discord.com/channels/${message.guildId}/${message.channelId}/${message.id}`,
        description: `**Before**\n${old.content.slice(0, 1900)}\n**After**\n${message.content.slice(0, 1900)}`,
        fields: [
          { name: "Channel", value: `<#${message.channelId}>`, inline: true },
          { name: "From", value: `${message.author}`, inline: true },
        ],
      });
    },
  }),

  event({
    name: "memberAdd",
    async run(client, { guild, user }) {
      if (guild) await writeLog(client, guild.id, { title: "Joined", description: `${user} ${user.tag}\nThe account is from ${time(user.createdAt, "relative")}.` });
    },
  }),

  event({
    name: "memberRemove",
    async run(client, { guildId, user }) {
      await writeLog(client, guildId, { title: "Left or was kicked", description: `${user} ${user.tag}` });
    },
  }),

  event({
    name: "banAdd",
    async run(client, { guildId, user }) {
      await writeLog(client, guildId, { title: "Banned", description: `${user} ${user.tag}` });
    },
  }),

  event({
    name: "banRemove",
    async run(client, { guildId, user }) {
      await writeLog(client, guildId, { title: "Ban lifted", description: `${user} ${user.tag}` });
    },
  }),
];
