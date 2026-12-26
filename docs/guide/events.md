# Events and intents

```ts
client.on("messageCreate", async (message) => {
  if (message.author.bot) return;
  if (message.content === "!ping") await message.reply("Pong!");
});
```

| Event | You receive | When |
| --- | --- | --- |
| `ready` | | The bot is online, or has started a new session |
| `messageCreate` | `Message` | A message was sent |
| `messageUpdate` | `Message` | A message was edited |
| `messageDelete` | `{ id, channelId, guildId }` | A message was deleted, once per message for bulk deletes |
| `interactionCreate` | `Interaction` | A command, button, menu or form was used, before its handler |
| `disconnect` | `{ code, reason, reconnecting }` | The connection was lost |
| `error` | `Error` | The connection failed for good, or one of your handlers threw |
| `raw` | Discord's packet | Any gateway event, exactly as Discord sent it |

::: warning Always listen to `error`
As with any Node.js event emitter, an `error` event without a listener stops the process.
:::

## Intents

Intents tell Discord which events to send. Message events need `guildMessages`, and slash commands
need none.

```ts
const client = new Client(process.env.BOT_TOKEN, {
  intents: ["guilds", "guildMessages", "messageContent"],
});
```

`messageContent`, `guildMembers` and `guildPresences` are privileged. Turn them on for your bot in
the [developer portal](https://discord.com/developers/applications) first, or `connect()` fails and
tells you which one is missing.

## Events without a helper

`raw` gives you everything Discord sends:

```ts
client.on("raw", (packet) => {
  if (packet.t === "GUILD_MEMBER_ADD") {
    console.log(`${packet.d.user.username} joined`);
  }
});
```
