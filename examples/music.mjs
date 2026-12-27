// A music bot: /play adds an uploaded file, and the buttons below "Now playing" control it.
import { button, Client, row, UserError } from "aypa";
import { voice } from "aypa/voice";

const client = new Client(process.env.BOT_TOKEN, { intents: ["guilds", "guildVoiceStates"] });
const audio = client.use(voice());
client.on("error", console.error);

const controls = row(
  button({ id: "music:pause", label: "Pause", emoji: "⏯️" }),
  button({ id: "music:skip", label: "Skip", emoji: "⏭️" }),
  button({ id: "music:loop", label: "Repeat", emoji: "🔁" }),
  button({ id: "music:stop", label: "Stop", emoji: "⏹️", style: "danger" }),
);

client.command({
  name: "play",
  description: "Play an audio file in your voice channel",
  guildOnly: true,
  options: {
    file: { type: "attachment", description: "What to play", required: true, fileTypes: ["audio"] },
  },
  async run(interaction, { file }) {
    const channel = interaction.member?.voice?.channel;
    if (!channel) throw new UserError("Join a voice channel first.");
    await interaction.defer();

    const known = audio.get(channel.guildId ?? "");
    const player = await audio.join(channel);
    if (!known) announce(player, interaction.channelId);

    player.add(file.url, { title: file.filename });
    await interaction.editReply(`Added **${file.filename}**.`);
  },
});

client.command({
  name: "volume",
  description: "Change the volume",
  guildOnly: true,
  options: {
    percent: { type: "integer", description: "100 is the original volume", required: true, min: 0, max: 200 },
  },
  async run(interaction, { percent }) {
    await playerOf(interaction).setVolume(percent / 100);
    await interaction.reply(`The volume is ${percent}%.`);
  },
});

client.component("music:*", async (interaction, action) => {
  const player = playerOf(interaction);
  if (action === "pause") {
    if (player.paused) player.resume();
    else player.pause();
    await interaction.reply({ content: player.paused ? "Paused." : "Playing again.", ephemeral: true });
  } else if (action === "loop") {
    player.loop = player.loop === "off" ? "track" : player.loop === "track" ? "queue" : "off";
    await interaction.reply({ content: `Repeat: ${player.loop}`, ephemeral: true });
  } else if (action === "skip") {
    player.skip();
    await interaction.reply({ content: "Skipped.", ephemeral: true });
  } else {
    player.leave();
    await interaction.reply("Stopped.");
  }
});

/**
 * Says what is playing, and leaves after 5 minutes without music.
 * @param {import("aypa/voice").Player} player
 * @param {string | null} channelId
 */
function announce(player, channelId) {
  /** @type {NodeJS.Timeout | undefined} */
  let timer;
  player.on("trackStart", async (track) => {
    clearTimeout(timer);
    if (channelId) await client.sendMessage(channelId, { content: `Now playing: **${track.title}**`, components: [controls] });
  });
  player.on("idle", () => {
    timer = setTimeout(() => player.leave(), 5 * 60_000);
  });
  player.on("leave", () => clearTimeout(timer));
}

/** @param {import("aypa").CommandInteraction | import("aypa").ComponentInteraction} interaction */
function playerOf({ guildId, member }) {
  const player = audio.get(guildId ?? "");
  if (!player) throw new UserError("Nothing is playing. Start with /play.");
  if (member?.voice?.channelId !== player.channelId) throw new UserError("Join my voice channel first.");
  return player;
}

await client.connect();
await client.syncCommands();
console.log(`${client.user.tag} is online`);
