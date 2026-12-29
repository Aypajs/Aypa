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
| `inAudience`, `askedToSpeakAt` | For [stages](#stages) |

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
also has the `member`. If you turned off the [cache](./remembering#remembering-nothing), `before` is always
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

## Channel status

The status is the text below the name of a voice channel:

```ts
const channel = client.channels.get("VOICE_CHANNEL_ID")!;

await channel.setVoiceStatus("Playing chess");
await channel.setVoiceStatus(null);
```

This needs the `SetVoiceChannelStatus` permission, and `ManageChannels` if the bot is not in the
channel. `voiceStatusUpdate` tells you about changes.

`fetchVoiceInfo()` asks for the status of a server's voice channels, and since when people are in them:

```ts
import { time } from "aypa";

const channel = client.channels.get("VOICE_CHANNEL_ID")!;

const info = await channel.guild?.fetchVoiceInfo();
const { status, startedAt } = info?.get(channel.id) ?? {};
if (startedAt) await channel.send(`${status ?? "The call"} started ${time(startedAt, "relative")}`);
```

## Region and effects

Discord chooses where a voice channel runs. If people hear each other badly, choose another place:

```ts
const regions = await client.fetchVoiceRegions();
const channel = client.channels.get("CHANNEL_ID")!;

await channel.edit({ voiceRegion: regions.find((region) => region.optimal)?.id ?? null });
```

`null` lets Discord choose again. `voiceEffect` tells you when someone sends an emoji or a sound into the
channel your bot is in, and `voiceStartUpdate` when the first person joins a voice channel or the last one leaves.

## Stages

In a stage channel, a few people speak and everyone else listens. Only Community servers can have
stage channels. Going live gives it a topic:

```ts
const channel = client.channels.get("STAGE_CHANNEL_ID")!;

const stage = await channel.startStage({ topic: "Questions and answers" });
await stage.edit({ topic: "One last question" });
await stage.end();
```

`notify: true` tells everyone in the server that it started, which needs the `MentionEveryone`
permission. `channel.fetchStage()` gets the stage that is live now.

Bring people who raise their hand on stage. This needs the `guildVoiceStates` intent:

```ts
client.on("voiceChange", async ({ before, after }) => {
  if (after?.askedToSpeakAt && !before?.askedToSpeakAt) await after.setSpeaker(true);
});
```

They still have to accept. `setSpeaker(false)` moves them back to the audience. The bot needs the
`ManageChannels`, `MuteMembers` and `MoveMembers` permissions.

## Audio

The bot can [play files, links and radio streams](./audio) in a voice channel, and
[soundboard sounds](./expressions#playing-a-sound).
