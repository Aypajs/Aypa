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

- **Lightweight:** no third-party code at runtime, only Node.js built-ins.
- **Reliable:** handles rate limits, reconnects and session resuming for you.
- **Typed:** written in TypeScript, with types for every option and event.
- **Flexible:** reach any Discord endpoint or event, even ones Aypa has no helper for.

> Aypa is in early development. Until 1.0, minor versions may include breaking changes.

## Installation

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

## Events

| Event           | Arguments                              | When                                                           |
| --------------- | -------------------------------------- | -------------------------------------------------------------- |
| `ready`         |                                        | The bot is online, or has started a new session                |
| `messageCreate` | `Message`                              | A message was sent                                             |
| `messageUpdate` | `Message`                              | A message was edited                                           |
| `messageDelete` | `{ id, channelId, guildId }`           | A message was deleted, once per message for bulk deletes       |
| `disconnect`    | `{ code, reason, reconnecting }`       | The connection was lost                                        |
| `error`         | `Error`                                | The connection failed for good, or one of your handlers threw  |
| `raw`           | Discord's packet                       | Any gateway event, exactly as Discord sent it                  |

Always listen to `error`. As with any Node.js event emitter, an `error` event without a listener
stops the process.

## Any Discord endpoint

`client.rest` can call the whole [Discord API](https://docs.discord.com/developers/reference), with
rate limits handled:

```ts
await client.rest.patch("/channels/CHANNEL_ID", {
  body: { topic: "Welcome!" },
  reason: "Shown in the audit log",
});
```

Every `Message` and `User` also has a `raw` property with the original data from Discord.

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

Short rate limits are waited out for you. `RateLimitError` is only thrown when the wait would be
longer than `rest.maxWait`, which is one minute by default.

## Links

- [npm](https://www.npmjs.com/package/aypa)
- [Changelog](https://github.com/Aypajs/Aypa/releases)
- [Issues](https://github.com/Aypajs/Aypa/issues)

## License

[MIT](LICENSE)
