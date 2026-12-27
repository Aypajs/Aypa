import { command } from "aypa";
import { playerOf } from "../../utils/music.js";

export default command({
  name: "pause",
  category: "music",
  description: "Pause the music, or go on with it",
  guildOnly: true,
  async run(interaction) {
    const player = playerOf(interaction);
    if (player.paused) player.resume();
    else player.pause();
    await interaction.reply(player.paused ? "Paused." : "Playing again.");
  },
});
