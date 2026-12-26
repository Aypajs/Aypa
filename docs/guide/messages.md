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

`data` can be a string, a `Buffer` or a `Blob`.

## Working with a message

```ts
await message.reply("Got it");
await message.edit("Updated"); // only the bot's own messages
await message.react("👍");
await message.delete();
```

If you only have the IDs, the client has the same actions: `editMessage`, `deleteMessage` and
`addReaction`.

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
