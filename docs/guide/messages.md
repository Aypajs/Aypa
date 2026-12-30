# Messages

## Sending

```ts
const message = await client.sendMessage("CHANNEL_ID", "Hello!");
```

Pass an object to add embeds, files, buttons or a reply:

```ts
await client.sendMessage("CHANNEL_ID", {
  content: "Here is the report",
  embeds: [{ title: "Report", description: "All good" }],
  files: [{ name: "report.txt", data: "Hello!" }],
  replyTo: "MESSAGE_ID",
});
```

`data` can be a string, a `Buffer` or a `Blob`. For a file on your computer, give its `path` instead. Then even a big one does not have
to fit in memory:

```ts
await client.sendMessage("CHANNEL_ID", {
  files: [{ path: "pictures/cat.png", description: "A cat asleep on a keyboard", spoiler: true }],
});
```

`description` tells people who cannot see a picture what is in it. `spoiler` hides the file until someone clicks on it. The file gets
the name it has on your computer, unless you set `name`.

To arrange text, images and buttons yourself, use a [layout](./layouts) instead of `content` and
`embeds`. There are also [polls](./polls), and `stickerIds` takes the IDs of up to three stickers of the
server.

### Without a sound or a preview

```ts
await client.sendMessage("CHANNEL_ID", { content: "The backup is done.", silent: true });
await client.sendMessage("CHANNEL_ID", { content: "https://github.com/Aypajs/Aypa", hidePreviews: true });
```

`silent` sends no notification to people's phones. `hidePreviews` leaves out the box that Discord shows below links. You can
hide it later too, with `message.hidePreviews()`. With the `ManageMessages` permission, that also works on messages of others.

### Voice messages

```ts
import { readFile } from "node:fs/promises";

await client.sendMessage("CHANNEL_ID", { voice: { data: await readFile("hello.ogg") } });
```

People see it like one recorded with the microphone button. Use an OGG file with Opus audio. With `ffmpeg`, you make one with
`ffmpeg -i hello.mp3 -c:a libopus hello.ogg`. `loudness` takes numbers from 0 to 1 for the picture of the sound.

A voice message has no text or embeds. In a server, the bot needs the `SendVoiceMessages` permission.

### Color themes

Share colors for Discord itself, which people can try out and use:

```ts
await client.sendMessage("CHANNEL_ID", {
  content: "Our colors for the winter:",
  theme: { colors: [0x5865f2, 0xeb459e], angle: 45, strength: 60, mode: "dark" },
});
```

This works in normal messages, but not in answers to commands or from webhooks. `message.theme` has the theme of a message.

## Working with a message

```ts
await message.reply("Got it");
await message.edit("Updated"); // only the bot's own messages
await message.react("👍");
await message.pin();
await message.forward("OTHER_CHANNEL_ID");
await message.startThread({ name: "Discussion" });
await message.delete();
```

If you only have the IDs, the client has the same actions: `editMessage`, `deleteMessage` and
`addReaction`.

`message.url` is a link to the message, for a log or a "Jump to message" button.

### What a message has

| | |
| --- | --- |
| `message.reactions` | Each emoji with its `count`, how many of these are super reactions (`superCount`), and whether the bot is one of them (`mine`) |
| `message.mentions` | The `users`, `members`, `roleIds` and `channelIds` in it, and whether it notified `everyone` |
| `message.attachments` | The files |
| `message.cleanText` | The text as people see it: `@Anna` and not `<@123>`. For logs, and to compare what people wrote |
| `message.usedBy` | Who used the command that the message answers. `null` for other messages |
| `message.stickers` | The stickers, with a link to each picture |
| `message.pinned` | Whether it is pinned |
| `message.webhookId` | Which webhook sent it. `null` for people and bots |
| `message.type` | What kind it is, such as `"default"`, `"reply"`, `"join"` or `"boost"` |
| `message.system` | Whether Discord wrote it, and not a person or bot |

The numbers of the reactions are from when Discord sent the message. For the ones of now, fetch it again:

```ts
const now = await client.fetchMessage(message.channelId, message.id);
const votes = now.reactions.find(({ emoji }) => emoji === "👍")?.count ?? 0;
```

### Changing the files

New `files` in an edit replace all old ones. With `keepFiles`, you say which ones stay:

```ts
const [first] = message.attachments;
if (first) await message.edit({ keepFiles: [first.id], files: [{ name: "new.txt", data: "Hello!" }] });
```

`keepFiles: []` removes all files.

### Replies

If someone replies to a message, `repliedTo` is that message. With it, a command can be about the message that someone replies to:

```ts
client.on("messageCreate", async (message) => {
  if (message.content !== "!quote") return;
  const quoted = message.repliedTo;
  await message.reply(quoted ? `${quoted.author.displayName}: ${quoted.content}\n${quoted.url}` : "Reply to a message with this command.");
});
```

It is `null` if the other message was deleted or Discord left it out. `repliedToId` may still have its ID then.

While you prepare a longer answer, `channel.sendTyping()` shows that the bot is typing.

In an announcement channel, `message.publish()` sends the message on to all channels that follow it.

## Older messages

```ts
const messages = await client.fetchMessages("CHANNEL_ID", { limit: 50 });
const fromBots = messages.filter((message) => message.author.bot);

await client.deleteMessages("CHANNEL_ID", fromBots.map((message) => message.id));
```

You get the newest message first, and 50 unless you set a `limit`. Aypa asks Discord once for every 100. Use `before` with a message ID
to go further back, or `after` for the messages after it.

### Cleaning up

`purge()` finds and deletes messages in one step. This deletes the last 200 messages of one person:

```ts
const channel = client.channels.get("CHANNEL_ID")!;

const count = await channel.purge({ limit: 200, userId: "USER_ID", reason: "Spam" });
console.log(`Deleted ${count} messages`);

await channel.purge({ limit: 50, filter: (message) => !message.pinned });
```

`limit` only counts messages that are deleted. The bot needs the `ManageMessages` and `ReadMessageHistory` permissions, and the
`messageContent` intent if your `filter` looks at the text.

For a few seconds, Discord can still list messages that are already deleted. A second `purge()` right after the first one can count them again.

::: warning
Discord refuses to delete several messages at once if they are older than two weeks, so `purge()` stops there. Use `message.delete()` for those.
:::

## Search

Search the messages of a whole server, like the search bar in Discord:

```ts
const guild = client.guilds.get("SERVER_ID")!;

const { messages, total } = await guild.searchMessages({
  content: "release",
  authorIds: ["USER_ID"],
  has: ["link"],
  sort: "oldest",
});
console.log(`${total} messages, the first one is: ${messages[0]?.content}`);
```

Leave messages out with a "-", such as `authorTypes: ["-bot"]`. `replyToUserIds`, `fileNames` and `embedSites` narrow it
down further, and `wordDistance: 0` finds the words of `content` only as that exact phrase.

You get up to 25 at a time. Use `offset` for the next ones. The bot needs the `ReadMessageHistory` permission, and the **Message Content
Intent** turned on in the developer portal.

## Pins and reactions

```ts
const channel = client.channels.get("CHANNEL_ID")!;
for (const { message, pinnedAt } of await channel.fetchPins()) {
  console.log(pinnedAt, message.content);
}

const fans = await message.fetchReactions("👍");
console.log(fans.map((user) => user.tag));
```

You get up to 50 pins and 100 users at a time. For the next ones, pass the last `pinnedAt` as
`before`, or the last user's ID as `after`.

`message.clearReactions()` removes all reactions, and `message.clearReactions("👍")` those with one
emoji. This needs the `ManageMessages` permission.

## Warnings about images

Discord scans images and videos. `message.mediaWarnings` has what it found: `"explicit"`, `"gore"` or
`"selfHarm"`.

```ts
client.on("messageCreate", async (message) => {
  if (message.mediaWarnings.length) await message.delete();
});
```

The scan can finish after the message was sent. Then the warnings come with `messageUpdate`. This needs
the `messageContent` intent.

## Forwarded messages

A forwarded message has no content of its own. The copy is in `message.forwarded`:

```ts
client.on("messageCreate", (message) => {
  if (message.forwarded) console.log(message.forwarded.content);
});
```

Discord does not say who wrote the original.

## Direct messages

```ts
await client.sendDirectMessage("USER_ID", "Your order is ready");
```

This fails with a [`DiscordAPIError`](./errors) if the user does not accept messages from the bot.

## Bold text, code and links

```ts
import { bold, code, codeBlock, link } from "aypa";

await client.sendMessage("CHANNEL_ID", {
  content: [
    `${bold("Version 2 is here!")} Install it with ${code("yarn add aypa")}.`,
    codeBlock("console.log('Hello!');", "js"),
    link("Read what is new", "https://aypajs.github.io/Aypa/"),
  ].join("\n"),
});
```

There are also `italic()`, `underline()`, `strikethrough()`, `spoiler()` and `quote()`.

Use `escapeText()` for text that people wrote, such as names and answers. It shows signs like `*` and `_` as they are, so nobody
can make the rest of your message bold or put in a wrong link:

```ts
import { escapeText } from "aypa";

client.on("memberAdd", (member) => client.sendMessage("CHANNEL_ID", `Welcome, ${escapeText(member.displayName)}!`));
```

## Times

`time()` shows a time to everyone in their own language and time zone. "relative" ones keep counting:

```ts
import { time } from "aypa";

const end = Date.now() + 60 * 60_000;
await client.sendMessage("CHANNEL_ID", `The vote ends ${time(end, "relative")}, at ${time(end, "time")}`);
```

The other styles are `"timeWithSeconds"`, `"date"`, `"longDate"`, `"dateTime"`, `"dateTimeWithSeconds"`,
`"longDateTime"` (the default) and `"fullDateTime"`.

## Pictures

`imageURL()` changes the size or format of avatars, banners, server icons and emojis:

```ts
import { imageURL } from "aypa";

const user = await client.fetchUser("USER_ID");
const large = imageURL(user.avatarURL, { size: 1024 });
const banner = imageURL(user.bannerURL, { size: 512, format: "webp" });
```

`user.avatarDecorationURL` is the frame around someone's picture. `member.bannerURL` and
`member.avatarDecorationURL` are the ones someone chose for a single server.

The size is a power of two from 16 to 4096. `banner` is `null` if there is none.

## Mentions

Aypa never pings `@everyone` or `@here` unless you allow it. Allow it for a single message:

```ts
await client.sendMessage("CHANNEL_ID", {
  content: "@everyone The event is starting!",
  allowedMentions: { everyone: true },
});
```

Or set the rules for every message with the client's `allowedMentions` option:

```ts
const client = new Client(process.env.BOT_TOKEN, {
  intents: ["guilds"],
  allowedMentions: { roles: false, repliedUser: false },
});
```
