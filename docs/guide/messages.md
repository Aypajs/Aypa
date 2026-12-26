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

To arrange text, images and buttons yourself, use a [layout](./layouts) instead of `content` and
`embeds`.

## Working with a message

```ts
await message.reply("Got it");
await message.edit("Updated"); // only the bot's own messages
await message.react("👍");
await message.pin();
await message.startThread({ name: "Discussion" });
await message.delete();
```

If you only have the IDs, the client has the same actions: `editMessage`, `deleteMessage` and
`addReaction`.

## Older messages

```ts
const messages = await client.fetchMessages("CHANNEL_ID", { limit: 50 });
const fromBots = messages.filter((message) => message.author.bot);

await client.deleteMessages("CHANNEL_ID", fromBots.map((message) => message.id));
```

You get up to 100 messages at a time, newest first. Use `before` with a message ID to go further back.

::: warning
Discord refuses to bulk delete messages older than two weeks. Use `message.delete()` for those.
:::

## Direct messages

```ts
await client.sendDirectMessage("USER_ID", "Your order is ready");
```

This fails with a [`DiscordAPIError`](./errors) if the user does not accept messages from the bot.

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
