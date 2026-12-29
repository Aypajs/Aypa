import { button, command, component, form, row, UserError } from "aypa";
import { copyOf, findTicket, ticketName, writeLog } from "../../utils/tickets.js";

// The IDs of the buttons carry the settings, so the bot needs no database: ticket:open:<team>:<log>
export default [
  command({
    name: "tickets",
    category: "tickets",
    description: "Put the ticket button in this channel",
    guildOnly: true,
    defaultMemberPermissions: ["ManageGuild"],
    // ManageThreads closes tickets. MentionEveryone lets the bot mention the team, which adds them to the thread.
    botPermissions: ["SendMessages", "ReadMessageHistory", "CreatePrivateThreads", "SendMessagesInThreads", "ManageThreads", "MentionEveryone"],
    options: {
      team: { type: "role", description: "Who answers the tickets", required: true },
      log: { type: "channel", description: "Where to write who opens and closes tickets, with a copy of closed ones", channelTypes: ["text"] },
    },
    async run(interaction, { team, log }) {
      await interaction.reply({
        content: "Do you need help? We answer in private.",
        components: [row(button({ id: `ticket:open:${team.id}:${log?.id ?? ""}`, label: "Open a ticket", style: "primary" }))],
      });
      if (!log) {
        await interaction.followUp({
          content: "Closed tickets are not saved, because you chose no `log` channel. To get a copy of them, delete the message with the button and use the command again with `log`.",
          ephemeral: true,
        });
      }
    },
  }),

  component("ticket:open:*", async (interaction, settings) => {
    const ticket = findTicket(interaction);
    if (ticket) throw new UserError(`You already have a ticket: ${ticket}`);
    await interaction.showForm({
      id: `ticket:form:${settings}`,
      title: "New ticket",
      fields: {
        topic: { label: "What is it about?", maxLength: 60 },
        problem: { label: "What happened?", style: "paragraph", maxLength: 1500 },
      },
    });
  }),

  form("ticket:form:*", async (interaction, settings) => {
    const [teamId = "", logId = ""] = settings.split(":");
    const { user, fields } = interaction;
    const channel = interaction.client.channels.get(interaction.channelId ?? "");
    if (!channel) throw new UserError("I cannot open tickets in this channel.");
    // Someone may have opened the form twice.
    const ticket = findTicket(interaction);
    if (ticket) throw new UserError(`You already have a ticket: ${ticket}`);

    await interaction.defer({ ephemeral: true });
    const thread = await channel.createThread({ name: ticketName(user, fields.topic), private: true });
    await thread.send({
      content: `${user} needs help, <@&${teamId}>.\n>>> ${fields.problem}`,
      components: [row(button({ id: `ticket:close:${logId}`, label: "Close", style: "danger" }))],
      allowedMentions: { users: [user.id], roles: [teamId] },
    });
    await interaction.editReply(`Your ticket is ${thread}.`);
    await writeLog(interaction, logId, `${user} opened ${thread}.`);
  }),

  component("ticket:close:*", async (interaction, logId) => {
    const thread = await interaction.client.fetchChannel(interaction.channelId ?? "");
    await interaction.reply({
      content: `${interaction.user} closed this ticket.`,
      components: [row(button({ id: `ticket:reopen:${logId}`, label: "Open again" }))],
    });
    await thread.edit({ archived: true, locked: true });
    if (!logId) return;
    const text = `${interaction.user} closed ${thread}.`;
    try {
      await writeLog(interaction, logId, text, [await copyOf(thread)]);
    } catch (error) {
      await writeLog(interaction, logId, `${text} I could not save a copy, and may need to attach files here.`);
      throw error;
    }
  }),

  component("ticket:reopen:*", async (interaction, logId) => {
    // After a restart, the bot only remembers open threads, so it asks Discord.
    const thread = await interaction.client.fetchChannel(interaction.channelId ?? "");
    // Has to come first, because nobody can write in a closed ticket.
    await thread.edit({ archived: false, locked: false });
    await interaction.update({ content: `${interaction.user} opened this ticket again.`, components: [] });
    await writeLog(interaction, logId, `${interaction.user} opened ${thread} again.`);
  }),
];
