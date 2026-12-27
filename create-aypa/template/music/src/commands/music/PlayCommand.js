import { command, UserError } from "aypa";
import { audio } from "../../client/client.js";

export default command({
  name: "play",
  category: "music",
  description: "Play an audio file in your voice channel",
  guildOnly: true,
  options: {
    file: { type: "attachment", description: "What to play", required: true, fileTypes: ["audio"] },
  },
  async run(interaction, { file }) {
    const channel = interaction.member?.voice?.channel;
    if (!channel) throw new UserError("Join a voice channel first.");
    await interaction.defer();
    const player = await audio.join(channel);
    const track = player.add(file.url, { title: file.filename });
    const waiting = player.queue.includes(track);
    await interaction.editReply(waiting ? `Added **${track.title}** to the queue.` : `Playing **${track.title}**.`);
  },
});
