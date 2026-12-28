<div align="center">

<br />

<a href="https://www.npmjs.com/package/aypa"><img src="docs/logo.svg" width="546" alt="Aypa" /></a>

<br />
<br />

<a href="https://www.npmjs.com/package/aypa"><img src="https://img.shields.io/npm/v/aypa" alt="npm version" /></a>
<a href="https://www.npmjs.com/package/aypa"><img src="https://img.shields.io/npm/dt/aypa" alt="npm downloads" /></a>
<a href="LICENSE"><img src="https://img.shields.io/npm/l/aypa" alt="License" /></a>

<p>A fast, lightweight and fully typed Discord API library for Node.js.</p>

</div>

- **Lightweight:** a small package built on what Node.js already includes.
- **Reliable:** handles rate limits, reconnects and session resuming for you.
- **Typed:** written in TypeScript, with types for every option and event.
- **Flexible:** reach any Discord endpoint or event, even ones Aypa has no helper for.

## Start a new bot

```sh
yarn create aypa
npm create aypa@latest
pnpm create aypa
bun create aypa
```

This makes a bot with folders for commands and events, in JavaScript or TypeScript, and with moderation,
welcome messages, music, tickets, reminders, levels, roles to pick, giveaways or logs if you want. `yarn dev` runs it and swaps the files that you change, and
`yarn test` tries it without Discord. Add more with `yarn aypa add`, and
let `yarn aypa doctor` find out why something does not work. The
[guide](https://aypajs.github.io/Aypa/guide/getting-started) shows how to get a token. Coming from
Discord.js? See [what is different](https://aypajs.github.io/Aypa/guide/from-discord-js).

## Add it to a project

Requires Node.js 22.12 or newer.

```sh
yarn add aypa
npm install aypa
pnpm add aypa
bun add aypa
```

## Quick start

```ts
import { Client } from "aypa";

const client = new Client(process.env.BOT_TOKEN, {
  intents: ["guilds", "guildMessages", "messageContent"],
});

client.on("messageCreate", async (message) => {
  if (message.content === "!ping") await message.reply("Pong!");
});

client.on("error", console.error);

await client.connect();
console.log(`${client.user.tag} is online`);
```

`messageContent` is a privileged intent. Turn on **Message Content Intent** for your bot in the
[Discord developer portal](https://discord.com/developers/applications), or `connect()` will fail.

Using CommonJS? `const { Client } = require("aypa")` works too.

## Messages

```ts
const message = await client.sendMessage("CHANNEL_ID", {
  content: "Here is the report",
  embeds: [{ title: "Report", description: "All good" }],
  files: [{ name: "report.txt", data: "Hello!" }],
});

await message.edit("Updated");
await message.react("👍");
await message.delete();
```

Aypa never pings `@everyone` or `@here` unless you allow it, either for one message or for all of
them through the client's `allowedMentions` option:

```ts
await client.sendMessage("CHANNEL_ID", {
  content: "@everyone The event is starting!",
  allowedMentions: { everyone: true },
});
```

### Layouts

Arrange text, images and buttons yourself instead of using `content` and `embeds`:

```ts
import { container, section, separator, text, thumbnail } from "aypa";

await client.sendMessage("CHANNEL_ID", {
  layout: [
    container({ color: 0x439cfb }, [
      text("# Weekly report"),
      separator(),
      section("**120** new members", thumbnail("https://example.com/chart.png")),
    ]),
  ],
});
```

See the [layout guide](https://aypajs.github.io/Aypa/guide/layouts).

### Polls

```ts
await client.sendMessage("CHANNEL_ID", {
  poll: { question: "Pizza or pasta?", answers: ["Pizza", "Pasta"], hours: 24 },
});
```

See the [poll guide](https://aypajs.github.io/Aypa/guide/polls).

### Webhooks

Post without a running bot:

```ts
import { Webhook } from "aypa";

const webhook = new Webhook(process.env.WEBHOOK_URL);
await webhook.send({ username: "Releases", content: "Version 2 is out!" });
```

## Slash commands

```ts
client.command({
  name: "roll",
  description: "Roll a dice",
  options: {
    sides: { type: "integer", description: "How many sides", required: true, min: 2 },
  },
  async run(interaction, { sides }) {
    await interaction.reply(`You rolled ${1 + Math.floor(Math.random() * sides)}`);
  },
});

await client.syncCommands();
```

The option values are typed for you: `sides` is a `number` here, and would be `number | undefined`
if it were not required.

`syncCommands()` makes the commands on Discord the same as the ones you registered. It only sends
something when there is a difference, so you can call it on every start. To try commands in one server,
use `syncCommands({ guildId: "SERVER_ID" })`.

- **Subcommands:** put a space in the name, like `"tag add"`.
- **Right-click commands:** set `type` to `"user"` or `"message"`.
- **Suggestions:** give an option an `autocomplete` function that returns them.
- **Translations:** set `nameTranslations` and `descriptionTranslations`.
- **Cooldowns:** set `cooldown` to the seconds each person has to wait.
- **Permissions:** set `botPermissions` to what the bot needs, or `ownerOnly` for your own commands.
- **Checks:** give `checks` functions that return `true`, or a text that says why not.
- **Typed:** with `typed: true`, people can also write `!roll 6`. See the [guide](https://aypajs.github.io/Aypa/guide/typed-commands).
- **Everywhere:** with `userInstall`, people can add the bot to their account and use the command in any chat.

Give each command and event its own file, and load them all with `await client.load("./commands", "./events")`.
See the [guide](https://aypajs.github.io/Aypa/guide/folders).

Discord expects an answer within 3 seconds. If you need longer, call `await interaction.defer()` first
and `await interaction.editReply(...)` when you are done. Add `ephemeral: true` to a reply to show it
only to the user.

## Members and moderation

```ts
client.command({
  name: "kick",
  description: "Remove someone from the server",
  guildOnly: true,
  defaultMemberPermissions: ["KickMembers"],
  options: {
    member: { type: "member", description: "Who", required: true },
  },
  async run(interaction, { member }) {
    if (!member || !interaction.member?.outranks(member)) {
      return interaction.reply({ content: "You can't kick them.", ephemeral: true });
    }
    await member.kick(`By ${interaction.user.tag}`);
    await interaction.reply(`${member.displayName} was kicked.`);
  },
});
```

Members also have `timeout()`, `ban()`, `addRole()`, `setNickname()` and `can()`. Servers, channels
and roles can be created, edited and deleted. See the
[moderation guide](https://aypajs.github.io/Aypa/guide/moderation).

### Raids and inactive members

```ts
const guild = client.guilds.get("SERVER_ID");

await guild?.pause({ invites: 2, directMessages: 2 }); // hours
console.log(await guild?.countInactiveMembers({ days: 30 }));
```

### AutoMod

Let Discord stop messages before anyone sees them:

```ts
await client.guilds.get("SERVER_ID")?.createAutoModRule({
  name: "No invites",
  trigger: "keywords",
  keywords: ["*discord.gg/*"],
  block: "Please do not post invites.",
});
```

See the [AutoMod guide](https://aypajs.github.io/Aypa/guide/automod).

## Server setup

Change a server's settings, welcome screen and questions for new members, and your bot's own look:

```ts
const guild = client.guilds.get("SERVER_ID");

await guild?.edit({ verificationLevel: "medium", notifications: "mentions" });
await guild?.editBotProfile({ nickname: "Helper" });
```

See the [guide](https://aypajs.github.io/Aypa/guide/server-setup).

## Threads and forums

```ts
client.on("threadCreate", async (thread) => {
  if (thread.parentId === "FORUM_ID") await thread.send("Thanks for your post!");
});
```

Manage tags, archived threads and thread members too. See the
[guide](https://aypajs.github.io/Aypa/guide/forums).

## Voice channels

See who is in a voice channel, and move, mute or disconnect them:

```ts
client.on("voiceChange", ({ userId, before, after }) => {
  if (!before && after) console.log(`${userId} joined ${after.channel?.name}`);
});
```

This needs the `guildVoiceStates` intent. See the
[voice guide](https://aypajs.github.io/Aypa/guide/voice).

### Playing audio

Play files, links and radio streams, with a queue, pause and volume:

```ts
import { voice } from "aypa/voice";

const audio = client.use(voice());

const channel = await client.fetchChannel("VOICE_CHANNEL_ID");
const player = await audio.join(channel);
player.add("intro.mp3");
player.add("https://example.com/radio.mp3");
```

This needs [FFmpeg](https://ffmpeg.org/download.html) and the `@snazzah/davey` package. See the
[audio guide](https://aypajs.github.io/Aypa/guide/audio).

## Invites, emojis, stickers, sounds, scheduled events and the audit log

```ts
const guild = client.guilds.get("SERVER_ID");

const kicks = await guild?.fetchAuditLog({ action: "memberKick" });
const events = await guild?.fetchScheduledEvents();
```

See the guides for [server tools](https://aypajs.github.io/Aypa/guide/server-tools) and
[stickers and sounds](https://aypajs.github.io/Aypa/guide/expressions).

## Buttons, menus and forms

```ts
import { button, row } from "aypa";

await client.sendMessage("CHANNEL_ID", {
  content: "Need help?",
  components: [row(button({ id: "ticket:open", label: "Open a ticket", style: "primary" }))],
});

client.component("ticket:open", async (interaction) => {
  await interaction.showForm({
    id: "ticket:form",
    title: "New ticket",
    fields: { problem: { label: "What is wrong?", style: "paragraph" } },
  });
});

client.form("ticket:form", async (interaction) => {
  await interaction.reply({ content: `Thanks! You wrote: ${interaction.fields.problem}`, ephemeral: true });
});
```

Handlers are matched by ID, so buttons on old messages keep working after a restart. End an ID with
`*` to match everything that starts with it: `client.component("vote:*", (interaction, choice) => ...)`.

Forms can also contain menus, radio buttons, checkboxes, color pickers and file uploads.

## Waiting for answers

Ask something and carry on in the same function:

```ts
client.command({
  name: "reset",
  description: "Reset your score",
  async run(interaction) {
    const sure = await interaction.confirm("Are you sure?", { danger: true });
    await interaction.editReply(sure ? "Done." : "Nothing changed.");
  },
});
```

Show a list with Back and Next buttons:

```ts
client.command({
  name: "help",
  description: "Read the help pages",
  run: (interaction) => interaction.pages(["First page", "Second page", "Third page"]),
});
```

You can also wait for a click with `interaction.waitForClick()`, a message with `channel.waitForMessage()`, a form with `interaction.askForm()`
and any event with `client.waitFor()`. See the
[guide](https://aypajs.github.io/Aypa/guide/waiting).

## Languages

Answer everyone in the language they use Discord in:

```ts
import { languages } from "aypa";

const texts = languages("en-US", {
  "en-US": { hello: "Hello, {name}!" },
  de: { hello: "Hallo, {name}!" },
});

client.command({
  name: "hello",
  description: "Say hello",
  run: (interaction) => interaction.reply(texts(interaction, "hello", { name: interaction.user })),
});
```

See the [guide](https://aypajs.github.io/Aypa/guide/languages).

## Tasks and saving

Do something every day, and keep settings and points in a file:

```ts
import { storage } from "aypa/storage";

const settings = storage("settings", { channel: "" });
settings.set("SERVER_ID", { channel: "CHANNEL_ID" });

client.task({
  name: "daily-question",
  every: "day",
  at: "09:00",
  timeZone: "Europe/Berlin",
  run: (client) => client.sendMessage(settings.get("SERVER_ID").channel, "Good morning!"),
});
```

Reminders that survive a restart work the same way. Saving needs Node.js 22.13 or newer. See the guides for
[tasks](https://aypajs.github.io/Aypa/guide/tasks) and [saving](https://aypajs.github.io/Aypa/guide/saving).

## Plugins

`client.use()` adds features from other packages, or your own. See the
[guide](https://aypajs.github.io/Aypa/guide/plugins).

## Bot status

```ts
client.setStatus({ type: "watching", text: "12 servers" });
```

Aypa restores it when the bot reconnects.

## Events

| Event           | Arguments                              | When                                                           |
| --------------- | -------------------------------------- | -------------------------------------------------------------- |
| `ready`         |                                        | The bot is online, or has started a new session                |
| `messageCreate` | `Message`                              | A message was sent                                             |
| `messageUpdate` | `Message`                              | A message was edited                                           |
| `messageDelete` | `{ id, channelId, guildId }`           | A message was deleted, once per message for bulk deletes       |
| `interactionCreate` | `Interaction`                      | A command, button, menu or form was used, before its handler   |
| `disconnect`    | `{ code, reason, reconnecting, shard }` | The connection was lost                                        |
| `error`         | `Error`                                | The connection failed for good, or one of your handlers threw  |
| `raw`           | Discord's packet                       | Any gateway event, exactly as Discord sent it                  |

There are also events for servers, members, bans, channels, roles, reactions, voice channels,
polls, invites and more. See the
[full list](https://aypajs.github.io/Aypa/guide/events).

Always listen to `error`. As with any Node.js event emitter, an `error` event without a listener
stops the process.

## Large bots

Bots in more than 2,500 servers need several connections to Discord, called shards. Aypa opens as
many as Discord recommends, and your code stays the same.

To use more than one processor core, start your bot in several processes. They share Discord's limits,
start again when they crash, and can ask each other:

```js
import { startProcesses } from "aypa/processes";

await startProcesses(new URL("./bot.js", import.meta.url));
```

```ts
client.processes.answer("servers", () => client.guilds.size);

const counts = await client.processes.ask("servers");
```

See the [guide](https://aypajs.github.io/Aypa/guide/sharding).

## Web mode

Let Discord send commands and clicks to a web address instead of keeping a connection open:

```ts
import { Client } from "aypa";

const client = new Client(process.env.BOT_TOKEN, { publicKey: process.env.PUBLIC_KEY });
await client.listen(3000);
```

See the [guide](https://aypajs.github.io/Aypa/guide/web).

## Any Discord endpoint

`client.rest` can call the whole [Discord API](https://docs.discord.com/developers/reference), with
rate limits handled:

```ts
await client.rest.patch("/channels/CHANNEL_ID", {
  body: { topic: "Welcome!" },
  reason: "Shown in the audit log",
});
```

Every `Message`, `User`, `Member`, `Guild`, `Channel` and `Role` also has a `raw` property with the original data from Discord.

## Errors

```ts
import { DiscordAPIError, RateLimitError } from "aypa";

try {
  await client.sendMessage("CHANNEL_ID", "Hello!");
} catch (error) {
  if (error instanceof DiscordAPIError) console.error(error.status, error.code, error.message);
  else if (error instanceof RateLimitError) console.error(`Try again in ${error.retryAfter} ms`);
  else throw error;
}
```

When a command, button or form handler fails, the person gets a short private reply, and the error goes
to the `error` event. Throw a `UserError` to show them your own message instead.

Short rate limits are waited out for you. `RateLimitError` is only thrown when the wait would be
longer than `rest.maxWait`, which is one minute by default.

## Test your bot

`aypa/testing` tries your bot without Discord. It needs no token and works with every test tool:

```ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { testBot } from "aypa/testing";
import client from "../src/client/client.js";

test("/ping answers", async () => {
  const bot = await testBot(client);
  const reply = await bot.command("ping");
  assert.equal(reply.content, "Pong!");
  bot.close();
});
```

You can press buttons, pick in menus, fill in forms, let people join, and choose what Discord answers. See the
[guide](https://aypajs.github.io/Aypa/guide/testing).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for how to help, and [SECURITY.md](SECURITY.md) for how to report a security problem.
Every change runs the tests on Windows and Linux. They use an imitation of Discord, so you do not need a
token to run them: `yarn install`, then `yarn test`. The voice tests also need [FFmpeg](https://ffmpeg.org/download.html). `yarn test:types` checks the types and every example in
the documentation, and `yarn test:bots` runs the example bots and the starters.

## Links

- [Documentation](https://aypajs.github.io/Aypa/)
- [Examples](https://github.com/Aypajs/Aypa/tree/main/examples)
- [npm](https://www.npmjs.com/package/aypa)
- [Changelog](https://github.com/Aypajs/Aypa/releases)
- [Issues](https://github.com/Aypajs/Aypa/issues)
- [Documentation as plain text](https://aypajs.github.io/Aypa/llms.txt), for AI assistants

## Versions

Nothing in the documentation changes its name or is removed before 2.0, so updating is safe. See
[what that covers](https://aypajs.github.io/Aypa/guide/versions).

## License

[MIT](LICENSE)
