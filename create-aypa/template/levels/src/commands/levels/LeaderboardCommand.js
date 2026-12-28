import { command } from "aypa";
import { levelOf, levels } from "../../utils/levels.js";

export default command({
  name: "leaderboard",
  category: "levels",
  description: "Show who has the most points",
  guildOnly: true,
  async run(interaction) {
    const best = levels.list({ within: interaction.guildId ?? "", sortBy: "points", limit: 10 });
    const lines = best.map(({ ids: [, userId], value: { points } }, i) => `${i + 1}. <@${userId}> level ${levelOf(points)}, ${points} points`);
    await interaction.reply({ content: lines.join("\n") || "Nobody has any points yet.", allowedMentions: { users: [] } });
  },
});
