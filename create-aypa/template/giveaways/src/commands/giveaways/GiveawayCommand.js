import { command, component, UserError } from "aypa";
import { announce, draw, ending, entries, find, finish, forgetOld, giveawayMessage, giveaways, suggest } from "../../utils/giveaways.js";

export default [
  // Has to be here too, so that the bot knows what to do when the time has come.
  ending,

  command({
    name: "giveaway start",
    category: "giveaways",
    description: "Give something away in this channel",
    guildOnly: true,
    defaultMemberPermissions: ["ManageGuild"],
    botPermissions: ["ViewChannel", "SendMessages"],
    options: {
      prize: { type: "string", description: "What people can win", maxLength: 200, required: true },
      in: { type: "integer", description: "How long it takes", min: 1, max: 60, required: true },
      unit: { type: "string", description: "Minutes, hours or days", choices: ["minutes", "hours", "days"], required: true },
      winners: { type: "integer", description: "How many people win. 1 if you leave it out", min: 1, max: 20 },
    },
    async run(interaction, { prize, in: count, unit, winners = 1 }) {
      const { id, client, channelId, guildId } = interaction;
      if (!channelId || !guildId) throw new UserError("This only works in a server.");
      await interaction.defer({ ephemeral: true });
      forgetOld();
      const endsAt = Date.now() + count * { minutes: 60_000, hours: 3_600_000, days: 86_400_000 }[unit];
      const giveaway = giveaways.set([guildId, id], { channelId, prize, winners, endsAt });
      const message = await client.sendMessage(channelId, giveawayMessage(id, giveaway));
      giveaways.set([guildId, id], { messageId: message.id });
      ending.at(new Date(endsAt), { guildId, id });
      await interaction.editReply("The giveaway has started. End it early with `/giveaway end`.");
    },
  }),

  command({
    name: "giveaway end",
    category: "giveaways",
    description: "Draw the winners now",
    guildOnly: true,
    defaultMemberPermissions: ["ManageGuild"],
    options: {
      giveaway: { type: "string", description: "Which one", required: true, autocomplete: (text, { guildId }) => suggest(guildId, text, false) },
    },
    async run(interaction, { giveaway: id }) {
      const { client, guildId } = interaction;
      if (!guildId || find(guildId, id)?.done !== false) throw new UserError("Pick one of the giveaways from the list.");
      await interaction.defer({ ephemeral: true });
      await finish(client, guildId, id);
      for (const waiting of ending.list()) if (waiting.data.id === id) ending.cancel(waiting.id);
      await interaction.editReply("The giveaway has ended.");
    },
  }),

  command({
    name: "giveaway redraw",
    category: "giveaways",
    description: "Draw one more winner, for example if someone does not answer",
    guildOnly: true,
    defaultMemberPermissions: ["ManageGuild"],
    options: {
      giveaway: { type: "string", description: "Which one", required: true, autocomplete: (text, { guildId }) => suggest(guildId, text, true) },
    },
    async run(interaction, { giveaway: id }) {
      const { client, guildId } = interaction;
      const winnerIds = guildId && find(guildId, id)?.done ? giveaways.get([guildId, id]).winnerIds : undefined;
      if (!guildId || !winnerIds) throw new UserError("Pick one of the giveaways from the list.");
      const winner = draw(id, 1, winnerIds);
      if (!winner.length) throw new UserError("Everyone who took part has won already.");
      await interaction.defer({ ephemeral: true });
      const giveaway = giveaways.set([guildId, id], { winnerIds: [...winnerIds, ...winner] });
      await announce(client, guildId, giveaway, winner);
      await interaction.editReply("There is a new winner.");
    },
  }),

  component("giveaway:join:*", async (interaction, id) => {
    const giveaway = giveaways.get([interaction.guildId ?? "none", id]);
    if (giveaway.drawn || giveaway.endsAt <= Date.now()) throw new UserError("This giveaway is over.");
    const entry = [id, interaction.user.id];
    const left = entries.delete(entry);
    if (!left) entries.set(entry, { joined: true });
    // Shows the new number of people on the button.
    await interaction.update(giveawayMessage(id, giveaway));
    await interaction.followUp({ content: left ? "You no longer take part." : "You take part. Good luck! Press the button again to leave.", ephemeral: true });
  }),
];
