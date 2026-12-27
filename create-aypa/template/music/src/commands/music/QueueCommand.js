import { command } from "aypa";
import { playerOf } from "../../utils/music.js";

export default command({
  name: "queue",
  category: "music",
  description: "Show what is playing and what comes next",
  guildOnly: true,
  async run(interaction) {
    const player = playerOf(interaction);
    const { current, queue } = player;
    const next = queue.slice(0, 10).map(({ title }, i) => `${i + 1}. ${title}`);
    const now = current ? `Now playing: **${current.title}**` : "Nothing is playing.";
    await interaction.reply([now, ...next].join("\n"));
  },
});
