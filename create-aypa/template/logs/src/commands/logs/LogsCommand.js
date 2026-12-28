import { command, UserError } from "aypa";
import { logs } from "../../utils/logs.js";

export default command({
  name: "logs",
  category: "logs",
  description: "Choose where to write what happens in the server",
  guildOnly: true,
  defaultMemberPermissions: ["ManageGuild"],
  options: {
    channel: { type: "channel", description: "Only your team should see it. Leave out to turn the logs off", channelTypes: ["text"] },
  },
  async run(interaction, { channel }) {
    const { client, guildId } = interaction;
    if (!guildId) throw new UserError("This only works in a server.");
    if (!channel) {
      logs.delete(guildId);
      return interaction.reply({ content: "The logs are off.", ephemeral: true });
    }
    await interaction.defer({ ephemeral: true });
    try {
      // An embed, like the logs, because the bot needs a permission of its own for those.
      await client.sendMessage(channel.id, { embeds: [{ description: "Deleted and edited messages, and who joins and leaves, are written here from now on." }] });
    } catch {
      throw new UserError(`I cannot write in ${channel}. Let me see the channel and send messages and embeds there.`);
    }
    logs.set(guildId, { channelId: channel.id });
    await interaction.editReply(`The logs are in ${channel}.`);
  },
});
