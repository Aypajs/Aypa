import { command } from "aypa";

export default command({
  name: "help",
  category: "general",
  description: "Show what the bot can do",
  async run(interaction) {
    const commands = interaction.client.commands.filter(({ type, ownerOnly }) => type === "slash" && !ownerOnly);
    const categories = Map.groupBy(commands, ({ category }) => category ?? "other");
    const parts = [...categories].map(([category, list]) => {
      const lines = list.map(({ name, description }) => `\`/${name}\` ${description}`);
      return `### ${category.charAt(0).toUpperCase()}${category.slice(1)}\n${lines.join("\n")}`;
    });
    await interaction.reply({ content: parts.join("\n"), ephemeral: true });
  },
});
