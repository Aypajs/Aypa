// A reward once a day. It is saved in a database, so that a restart does not reset it.
import { Client, UserError } from "aypa";
import { DatabaseSync } from "node:sqlite";

const DAY = 24 * 60 * 60 * 1000;
const REWARD = 100;

const db = new DatabaseSync(process.env.DATABASE ?? "coins.db");
db.exec("CREATE TABLE IF NOT EXISTS people (id TEXT PRIMARY KEY, coins INTEGER NOT NULL, claimed INTEGER NOT NULL) STRICT");
// Checks the time and pays in one step, so that two commands at once cannot both get the reward.
const claim = db.prepare(`
  INSERT INTO people (id, coins, claimed) VALUES (:id, :reward, :now)
  ON CONFLICT (id) DO UPDATE SET coins = coins + :reward, claimed = :now WHERE claimed <= :now - ${DAY}
  RETURNING coins
`);
const find = db.prepare("SELECT coins, claimed FROM people WHERE id = ?");
const top = db.prepare("SELECT id, coins FROM people ORDER BY coins DESC LIMIT 10");

const client = new Client(process.env.BOT_TOKEN, { intents: ["guilds"] });
client.on("error", console.error);

client.command({
  name: "daily",
  description: "Collect your daily coins",
  async run(interaction) {
    const { id } = interaction.user;
    const result = claim.get({ id, reward: REWARD, now: Date.now() });
    if (!result) {
      const next = Math.ceil((Number(find.get(id)?.claimed) + DAY) / 1000);
      throw new UserError(`You can collect again <t:${next}:R>.`);
    }
    await interaction.reply(`You got ${REWARD} coins. Now you have ${result.coins}.`);
  },
});

client.command({
  name: "rich",
  description: "Show who has the most coins",
  async run(interaction) {
    const lines = top.all().map(({ id, coins }, i) => `${i + 1}. <@${id}>: ${coins}`);
    await interaction.reply({ content: lines.join("\n") || "Nobody has coins yet.", allowedMentions: { users: false } });
  },
});

await client.connect();
await client.syncCommands();
console.log(`${client.user.tag} is online`);
