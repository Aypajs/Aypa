import { command } from "aypa";
import { playerOf } from "../../utils/music.js";

export default command({
  name: "stop",
  category: "music",
  description: "Stop the music and leave",
  guildOnly: true,
  async run(interaction) {
    const player = playerOf(interaction);
    player.leave();
    await interaction.reply("Stopped.");
  },
});
