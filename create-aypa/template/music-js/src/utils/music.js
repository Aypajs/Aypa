import { UserError } from "aypa";
import { audio } from "../client/client.js";

/**
 * The player of this server. Stops the command if the person is not in the same voice channel.
 * @param {import("aypa").CommandInteraction} interaction
 */
export function playerOf({ guildId, member }) {
  const player = audio.get(guildId ?? "");
  if (!player) throw new UserError("Nothing is playing. Start with /play.");
  if (member?.voice?.channelId !== player.channelId) throw new UserError("Join my voice channel first.");
  return player;
}
