import { command } from "aypa";

export default command({
  name: "ping",
  category: "general",
  description: "Check that the bot is alive",
  async run(interaction) {
    await interaction.reply("Pong!");
  },
});
