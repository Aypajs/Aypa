import { button, row, type Setup } from "aypa";

export default ((client) => {
  client.command({
    name: "roll",
    description: "Roll a dice",
    options: {
      sides: { type: "integer", description: "How many sides", min: 2, max: 100 },
    },
    run: (interaction, { sides = 6 }) => interaction.reply(roll(sides)),
  });

  // The "*" stands for the number of sides, which is part of the button ID.
  client.component("roll:*", (interaction, sides) => interaction.reply(roll(Number(sides))));
}) satisfies Setup;

function roll(sides: number) {
  return {
    content: `You rolled ${1 + Math.floor(Math.random() * sides)}`,
    components: [row(button({ id: `roll:${sides}`, label: "Roll again" }))],
  };
}
