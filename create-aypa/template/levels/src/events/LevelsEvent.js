import { event } from "aypa";
import { levelOf, levels } from "../utils/levels.js";

const POINTS = 20;
/** Only one message a minute counts, so that nobody gets ahead by writing a lot of short ones. */
const PAUSE = 60_000;

export default event({
  name: "messageCreate",
  async run(client, { guildId, channelId, author }) {
    if (!guildId || author.bot) return;
    const id = [guildId, author.id];
    const before = levels.get(id);
    if (Date.now() - before.lastAt < PAUSE) return;
    const { points } = levels.update(id, ({ points }) => ({ points: points + POINTS, lastAt: Date.now() }));
    const level = levelOf(points);
    if (level === levelOf(before.points)) return;
    // The bot may not be allowed to write in this channel.
    await client.sendMessage(channelId, `${author} is now level ${level}!`).catch(() => {});
  },
});
