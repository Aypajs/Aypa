# Playing audio

Play files, links and radio streams in a voice channel, with a queue, pause and volume.

Audio is a [plugin](./plugins) in the `aypa` package, so bots that do not use it never load it. It needs one
more package for the encryption that Discord requires:

::: code-group

```sh [yarn]
yarn add @snazzah/davey
```

```sh [npm]
npm install @snazzah/davey
```

```sh [pnpm]
pnpm add @snazzah/davey
```

```sh [bun]
bun add @snazzah/davey
```

:::

Then install [FFmpeg](https://ffmpeg.org/download.html), which turns every audio format into the one Discord
uses. Only `.ogg` files with Opus audio work without it.

::: tip
`yarn create aypa` has a music extra that sets all of this up, with `/play`, `/skip`, `/pause`, `/queue` and
`/stop`.
:::

## Your first sound

```ts
import { Client } from "aypa";
import { voice } from "aypa/voice";

const client = new Client(process.env.BOT_TOKEN, { intents: ["guilds", "guildVoiceStates"] });
const audio = client.use(voice());

client.command({
  name: "hello",
  description: "Say hello in your voice channel",
  guildOnly: true,
  async run(interaction) {
    const channel = interaction.member?.voice?.channel;
    if (!channel) return interaction.reply("Join a voice channel first.");

    await interaction.defer();
    const player = await audio.join(channel);
    const track = await player.play("hello.mp3");
    await interaction.editReply("Hello!");

    await track.finished;
    player.leave();
  },
});
```

The bot needs the `Connect` and `Speak` permissions, and the `guildVoiceStates` intent. In a stage channel, it also has to
[become a speaker](./voice#stages).

If FFmpeg is not installed for the whole computer, say where it is: `voice({ ffmpeg: "C:/ffmpeg/ffmpeg.exe" })`.

## What you can play

- **A file:** `player.play("music/intro.mp3")`
- **A link:** `player.play("https://example.com/song.mp3")`. Radio streams work too.
- **A `Readable` stream** with audio in any format, for example from a text-to-speech service.

`play()` fails if something cannot be played, and tells you why. It does not support YouTube and Spotify, because their rules
do not allow it.

::: warning Audio from other people
Do not pass what people type to `play()` or `add()`. A text without `https://` opens a file on your computer, and a link can
lead into your own network. Let them upload a file with an `attachment` option instead, and use its `url`.
:::

## The queue

`play()` starts right away. `add()` waits until everything before it is over:

```ts
import type { Player } from "aypa/voice";

function playAlbum(player: Player) {
  player.add("one.mp3", { title: "One" });
  player.add("two.mp3", { title: "Two" });

  player.on("trackStart", (track) => console.log(`Now playing: ${track.title}`));
  player.on("trackError", (error, track) => console.error(`${track.title} did not work`, error));
  player.on("idle", () => player.leave());
}
```

| Player | What it does |
| --- | --- |
| `play(source, { title, data, start })` | Plays something now, and goes on with the queue after it |
| `add(source, { title, data, start })` | Puts something at the end of the queue |
| `current`, `queue` | What is playing, and what comes next |
| `skip()`, `stop()` | Goes on with the next one, or stops and empties the queue |
| `pause()`, `resume()`, `paused` | |
| `seek(seconds)` | Jumps to a position. Not for streams |
| `setVolume(volume)`, `volume` | From 0 to 2, where 1 is the original volume |
| `loop` | `"off"`, `"track"` or `"queue"` |
| `remove(track)`, `shuffle()`, `clear()` | Changes the queue |
| `setMuted(muted)` | Shows everyone that the bot is muted |
| `leave()` | Leaves the channel |

A track has a `title`, your own `data`, its `duration` and `position` in seconds, and `finished`, which you can wait for.
`duration` is `null` for live streams.

| Event | When |
| --- | --- |
| `trackStart`, `trackEnd` | A track starts, or is over for any reason |
| `trackError` | A track did not work. Without a listener, the error goes to `client.on("error")` |
| `idle` | Nothing is left to play |
| `leave` | The bot is out of the channel, with the reason |

`audio.get(guildId)` finds the player of a server again, and `audio.players` has all of them. Calling `join()` with another
channel of the same server moves the bot, and the music goes on.

After a network problem, the player connects again by itself and continues. If that does not work, it leaves, and the `leave`
event has the `error`.

## Listening

::: warning Experimental
Discord does not document this part for bots, so it can stop working at any time.
:::

::: danger Ask people first
Recording someone without their consent is against the law in many places. Tell everyone what you record and why, and only
start when they agree.
:::

```ts
import type { Voice } from "aypa/voice";

async function voiceNote(audio: Voice) {
  client.command({
    name: "note",
    description: "Record a voice note of yourself, until you are silent",
    guildOnly: true,
    async run(interaction) {
      const channel = interaction.member?.voice?.channel;
      if (!channel) return interaction.reply("Join a voice channel first.");
      if (!(await interaction.confirm("Record your voice now, and save it?"))) return;

      const player = await audio.join(channel, { listen: true });
      await player.record(interaction.user.id, "note.ogg", { silence: 2, seconds: 60 });
      await interaction.editReply("Saved.");
    },
  });
}
```

- `player.record(userId, file)` saves what one person says as an `.ogg` file.
- `player.listen(userId)` gives you the same as a stream, for example for a speech-to-text service.
- Both end after a second of silence once the person has spoken. Change it with `silence`, and set a limit with `seconds`.
- The `speakStart` and `speakEnd` events tell you who is talking.

Without `listen: true`, the bot hears nothing and Discord shows it as deafened.

## Encryption

Discord encrypts voice channels from end to end, and Aypa takes part in that by itself. `player.encrypted` tells you whether
it is active. It is not while the bot is alone, or in stage channels.

## If it does not work

- **"The voice server did not answer":** a firewall, VPN or hosting service blocks UDP, which voice needs.
- **"This audio needs FFmpeg":** install it, then open a new terminal so that it is found.
- **The bot joins, but nobody hears it:** check the `Speak` permission, and in stage channels make the bot a speaker.
