import { command, UserError } from "aypa";

const TWO_WEEKS = 14 * 24 * 60 * 60 * 1000;

export default command({
  name: "clear",
  category: "moderation",
  description: "Delete the newest messages in this channel",
  guildOnly: true,
  defaultMemberPermissions: ["ManageMessages"],
  botPermissions: ["ManageMessages", "ReadMessageHistory"],
  options: {
    count: { type: "integer", description: "How many messages", required: true, min: 1, max: 100 },
  },
  async run(interaction, { count }) {
    const { client, channelId } = interaction;
    if (!channelId) return;
    await interaction.defer({ ephemeral: true });
    const messages = await client.fetchMessages(channelId, { limit: count });
    // Discord does not let bots delete older messages all at once.
    const recent = messages.filter(({ createdAt }) => createdAt.getTime() > Date.now() - TWO_WEEKS);
    if (!recent.length) throw new UserError("There are no messages from the last two weeks here.");
    await client.deleteMessages(channelId, recent.map(({ id }) => id));
    await interaction.editReply(`Deleted ${recent.length} messages.`);
  },
});
