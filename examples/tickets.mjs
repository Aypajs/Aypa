// Support tickets: a button opens a form, and the answer opens a private thread with the team.
import { button, Client, row, UserError } from "aypa";

const client = new Client(process.env.BOT_TOKEN, { intents: ["guilds"] });
client.on("error", console.error);

client.command({
  name: "tickets",
  description: "Put the ticket button in this channel",
  guildOnly: true,
  defaultMemberPermissions: ["ManageGuild"],
  // ManageThreads closes the tickets. MentionEveryone lets the bot mention the team, which adds them to the thread.
  botPermissions: ["SendMessages", "CreatePrivateThreads", "SendMessagesInThreads", "ManageThreads", "MentionEveryone"],
  options: {
    team: { type: "role", description: "Who answers the tickets", required: true },
  },
  async run(interaction, { team }) {
    await interaction.reply({
      content: "Do you need help? We answer in private.",
      components: [row(button({ id: `ticket:open:${team.id}`, label: "Open a ticket", style: "primary" }))],
    });
  },
});

client.component("ticket:open:*", async (interaction, teamId) => {
  await interaction.showForm({
    id: `ticket:form:${teamId}`,
    title: "New ticket",
    fields: {
      topic: { label: "What is it about?", maxLength: 80 },
      problem: { label: "What happened?", style: "paragraph" },
    },
  });
});

client.form("ticket:form:*", async (interaction, teamId) => {
  const channel = client.channels.get(interaction.channelId ?? "");
  if (!channel) throw new UserError("This does not work here.");
  await interaction.defer({ ephemeral: true });
  const { topic, problem } = interaction.fields;
  const thread = await channel.createThread({ name: `${interaction.user.username}: ${topic}`.slice(0, 100), private: true });
  await thread.send({
    content: `${interaction.user} needs help, <@&${teamId}>.\n>>> ${problem}`,
    components: [row(button({ id: "ticket:close", label: "Close", style: "danger" }))],
    allowedMentions: { users: [interaction.user.id], roles: [teamId] },
  });
  await interaction.editReply(`Your ticket is ${thread}.`);
});

client.component("ticket:close", async (interaction) => {
  await interaction.reply("Closed. Thank you!");
  await client.channels.get(interaction.channelId ?? "")?.edit({ archived: true, locked: true });
});

await client.connect();
await client.syncCommands();
console.log(`${client.user.tag} is online`);
