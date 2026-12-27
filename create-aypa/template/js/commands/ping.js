/** @param {import("aypa").Client} client */
export default (client) => {
  client.command({
    name: "ping",
    description: "Check that the bot is alive",
    run: (interaction) => interaction.reply("Pong!"),
  });
};
