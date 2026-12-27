# Voice channels

See who is in a voice channel, and move, mute or disconnect them. This needs the `guildVoiceStates`
intent:

```ts
const client = new Client(process.env.BOT_TOKEN, {
  intents: ["guilds", "guildVoiceStates"],
});
```

## Who is there

```ts
const channel = client.channels.get("CHANNEL_ID")!;

await channel.send(`In this channel: ${channel.voiceStates.join(", ")}`);
```

Each entry is a `VoiceState`. It mentions the user when you put it in a message, and tells you more:

| Property | Meaning |
| --- | --- |
| `userId`, `channelId`, `channel` | Who is in which channel |
| `muted`, `deafened` | Done by a moderator |
| `selfMuted`, `selfDeafened` | Done by the user |
| `streaming`, `camera` | Whether they share their screen or camera |

`guild.voiceStates` has everyone in the server's voice channels by user ID, and `member.voice` is
`null` for members who are in none.

## Joining and leaving

```ts
client.on("voiceChange", ({ userId, before, after }) => {
  if (before?.channelId === after?.channelId) return; // muted, started streaming and so on

  if (!before) console.log(`${userId} joined ${after?.channel?.name}`);
  else if (!after) console.log(`${userId} left ${before.channel?.name}`);
  else console.log(`${userId} moved to ${after.channel?.name}`);
});
```

`before` is `null` if they were not in a voice channel, and `after` is `null` if they left. The event
also has the `member`. If you turned off the [cache](./servers#what-aypa-remembers), `before` is always
`undefined`.

## Moderating

```ts
client.command({
  name: "gather",
  description: "Bring everyone to your voice channel",
  guildOnly: true,
  defaultMemberPermissions: ["MoveMembers"],
  async run(interaction) {
    const target = interaction.member?.voice?.channelId;
    if (!target) return interaction.reply("Join a voice channel first.");

    await interaction.defer();
    for (const state of interaction.guild?.voiceStates.values() ?? []) {
      if (state.channelId !== target) await state.moveTo(target);
    }
    await interaction.editReply("Everyone is here.");
  },
});
```

| Action | Permission the bot needs |
| --- | --- |
| `moveTo(channelId, reason)`, `disconnect(reason)` | `MoveMembers` |
| `setMuted(true, reason)` | `MuteMembers` |
| `setDeafened(true, reason)` | `DeafenMembers` |

Without the intent, `guild.fetchVoiceState(userId)` asks Discord for one user. It fails with a
[`DiscordAPIError`](./errors) if they are not in a voice channel.

Aypa cannot play or record audio.
