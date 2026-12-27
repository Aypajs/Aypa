import { button, command, component, row } from "aypa";

export default [
  command({
    name: "roll",
    category: "general",
    description: "Roll a dice",
    options: {
      sides: { type: "integer", description: "How many sides", min: 2, max: 100 },
    },
    async run(interaction, { sides = 6 }) {
      await interaction.reply(roll(sides));
    },
  }),

  // The "*" stands for the number of sides, which is part of the button's ID.
  component("roll:*", async (interaction, sides) => {
    await interaction.reply(roll(Number(sides)));
  }),
];

/** @param {number} sides */
function roll(sides) {
  return {
    content: `You rolled ${1 + Math.floor(Math.random() * sides)}`,
    components: [row(button({ id: `roll:${sides}`, label: "Roll again" }))],
  };
}
