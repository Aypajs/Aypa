import { command, component, row, select, time } from "aypa";
import { reminder, remindersOf } from "../../utils/reminders.js";

export default [
  command({
    name: "reminders",
    category: "reminders",
    description: "Show your reminders, and remove some",
    async run(interaction) {
      const mine = remindersOf(interaction.user.id);
      if (!mine.length) return interaction.reply({ content: "You have no reminders.", ephemeral: true });
      await interaction.reply({
        content: mine.map(({ due, data }) => `- ${time(due, "relative")}: ${data.text.slice(0, 40)}`).join("\n"),
        components: [
          row(
            select({
              id: "reminders:remove",
              placeholder: "Remove",
              max: mine.length,
              options: mine.map(({ id, data }) => ({ label: data.text.slice(0, 100), value: String(id) })),
            }),
          ),
        ],
        ephemeral: true,
      });
    },
  }),

  component("reminders:remove", async (interaction) => {
    const mine = remindersOf(interaction.user.id);
    const removed = mine.filter(({ id }) => interaction.values.includes(String(id)));
    for (const { id } of removed) reminder.cancel(id);
    await interaction.update({ content: `Removed ${removed.length}. See the rest with \`/reminders\`.`, components: [] });
  }),
];
