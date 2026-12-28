import { command, time, UserError } from "aypa";
import { reminder, remindersOf } from "../../utils/reminders.js";

const MOST = 25;

export default [
  // Has to be here too, so that the bot knows what to do when the time has come.
  reminder,

  command({
    name: "remind",
    category: "reminders",
    description: "Remind you of something later, in this channel",
    botPermissions: ["ViewChannel", "SendMessages"],
    options: {
      in: { type: "integer", description: "How many", min: 1, max: 365, required: true },
      unit: { type: "string", description: "Minutes, hours or days", choices: ["minutes", "hours", "days"], required: true },
      text: { type: "string", description: "What to remind you of", maxLength: 1000, required: true },
    },
    async run(interaction, { in: count, unit, text }) {
      const userId = interaction.user.id;
      const { channelId } = interaction;
      if (!channelId) throw new UserError("I cannot send reminders here.");
      if (remindersOf(userId).length >= MOST) throw new UserError(`You already have ${MOST} reminders. Remove one with \`/reminders\`.`);
      const { due } = reminder.in({ [unit]: count }, { userId, channelId, text });
      await interaction.reply({ content: `I will remind you ${time(due, "relative")}.`, ephemeral: true });
    },
  }),
];
