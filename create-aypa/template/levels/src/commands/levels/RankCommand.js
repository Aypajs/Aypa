import { command } from "aypa";
import { levelOf, levels } from "../../utils/levels.js";

export default command({
  name: "rank",
  category: "levels",
  description: "Show the level of someone",
  guildOnly: true,
  options: {
    member: { type: "member", description: "Who. Leave out for yourself" },
  },
  async run(interaction, { member }) {
    const user = member ?? interaction.user;
    const { points } = levels.get([interaction.guildId ?? "", user.id]);
    const level = levelOf(points);
    await interaction.reply({
      content: `${user} is level ${level} with ${points} points. The next level needs ${100 * (level + 1) ** 2}.`,
      allowedMentions: { users: [] },
    });
  },
});
