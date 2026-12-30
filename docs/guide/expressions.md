# Stickers and sounds

The examples use a server the bot is in:

```ts
const guild = client.guilds.get("SERVER_ID")!;
console.log(guild.stickers.length);
```

Making stickers and sounds needs the `CreateGuildExpressions` permission. Changing those of others
needs `ManageGuildExpressions`.

## Stickers

```ts
import { readFile } from "node:fs/promises";

const guild = client.guilds.get("SERVER_ID")!;

const sticker = await guild.createSticker({
  name: "Hello",
  emoji: "wave",
  image: await readFile("hello.png"),
});
await sticker.edit({ description: "A friendly wave" });
await sticker.delete();
```

`emoji` is the name of an emoji that fits, so Discord can suggest the sticker. The image is a PNG, APNG
or GIF of 320 × 320 pixels and up to 512 KB.

With the `guildExpressions` intent, `guild.stickers` stays up to date and `stickersUpdate` tells you
about changes. Without it, use `guild.fetchStickers()`.

### Stickers from Discord

Every bot can send the stickers that Discord has for everyone:

```ts
const [pack] = await client.fetchStickerPacks();
const sticker = pack!.stickers[0]!;
await client.sendMessage("CHANNEL_ID", { stickerIds: [sticker.id] });
```

## Soundboard

```ts
import { readFile } from "node:fs/promises";

const guild = client.guilds.get("SERVER_ID")!;

const sound = await guild.createSound({
  name: "Tada",
  emoji: "🎉",
  volume: 0.8,
  audio: await readFile("tada.mp3"),
});
await sound.edit({ volume: 0.5 });

for (const { name, emoji } of await guild.fetchSounds()) console.log(emoji, name);
```

`guild.fetchSound(id)` gets a single one. The audio is an MP3 or OGG file of up to 5.2 seconds and 512 KB. `soundCreate`, `soundUpdate` and
`soundDelete` need the `guildExpressions` intent.

## Playing a sound

The bot has to be in the voice channel:

```ts
const channel = client.channels.get("VOICE_CHANNEL_ID")!;

await channel.joinVoice();
const [sound] = await client.fetchDefaultSounds();
if (sound) await channel.playSound(sound);
await channel.leaveVoice();
```

`client.fetchDefaultSounds()` has the sounds every server can use, and `guild.fetchSounds()` those of a
server. The bot needs the `Connect`, `Speak` and `UseSoundboard` permissions, and `UseExternalSounds`
for sounds from another server.

The bot stays in the channel until you call `leaveVoice()`, or until it loses its connection to Discord
for longer. To play music or your own files, see [Playing audio](./audio).
