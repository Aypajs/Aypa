import { type CommandInteraction, UserError } from "aypa";
import type { Player } from "aypa/voice";
import { audio } from "../client/client.ts";

/** The player of this server. Stops the command if the person is not in the same voice channel. */
export function playerOf({ guildId, member }: CommandInteraction): Player {
  const player = audio.get(guildId ?? "");
  if (!player) throw new UserError("Nothing is playing. Start with /play.");
  if (member?.voice?.channelId !== player.channelId) throw new UserError("Join my voice channel first.");
  return player;
}
