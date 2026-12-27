import { command } from "aypa";
import { playerOf } from "../../utils/music.js";

export default command({
  name: "skip",
  category: "music",
  description: "Go on with the next track",
  guildOnly: true,
  async run(interaction) {
    const player = playerOf(interaction);
    const track = player.skip();
    await interaction.reply(track ? `Skipped **${track.title}**.` : "Nothing is playing.");
  },
});
