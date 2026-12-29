# Replying

Commands, buttons, menus and forms are all interactions, and you answer them the same way.

```ts
await interaction.reply("Done!");
await interaction.reply({
  content: "Only you can see this",
  ephemeral: true,
});
```

## When you need more time

Discord waits 3 seconds for an answer. Call `defer()` first to get 15 minutes:

```ts
await interaction.defer();
const report = await buildReport();
await interaction.editReply(report);
```

To keep the answer private, use `defer({ ephemeral: true })`.

## After the first reply

```ts
await interaction.editReply("Changed my mind");
await interaction.followUp("One more thing");
await interaction.deleteReply();
```

Discord accepts only one first answer. If you call `reply()` twice, Aypa throws an error that names
the method to use instead. Check `interaction.responded` if you are not sure.

## Start an Activity

If your app has an [Activity](https://docs.discord.com/developers/activities/overview), a game or website inside Discord, a command
or button can open it:

```ts
client.command({
  name: "play",
  description: "Start the game",
  run: (interaction) => interaction.launchActivity(),
});
```

It has to be the first answer, like a [form](./forms).

## Who, where and what

| Property | Value |
| --- | --- |
| `user` | The user who triggered it |
| `member` | Their server profile, or `null` in direct messages |
| `guildId`, `channelId` | Where it happened |
| `locale` | The user's language, such as `"en-US"` |
| `uploadLimit` | How many bytes a file in the answer can have. `null` for [typed commands](./typed-commands) |
| `raw` | Everything Discord sent |
