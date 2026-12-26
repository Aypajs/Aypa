# Slash commands

A command describes itself and handles its own use:

```ts
client.command({
  name: "remind",
  description: "Set a reminder",
  options: {
    text: { type: "string", description: "What to say", required: true },
    minutes: { type: "integer", description: "Minutes from now", min: 1 },
  },
  async run(interaction, { text, minutes = 10 }) {
    await interaction.reply(`In ${minutes} minutes: ${text}`);
  },
});
```

`text` is a `string` here. `minutes` is not required, so it is `number | undefined` until you give it
a default.

## Publish your commands

Discord only shows commands after you sync them:

```ts
// One server, good for testing
await client.syncCommands({ guildId: "SERVER_ID" });

// Every server
await client.syncCommands();
```

::: warning Syncing replaces the whole list
Commands on Discord that you have not registered are removed. Sync when your commands change, not on
every start. You can also sync from a separate script, since it works without connecting.
:::

## Option types

| Type | Your handler gets | Extra settings |
| --- | --- | --- |
| `string` | `string` | `choices`, `autocomplete`, `minLength`, `maxLength` |
| `integer`, `number` | `number` | `choices`, `autocomplete`, `min`, `max` |
| `boolean` | `boolean` | |
| `user` | `User` | |
| `member` | [`Member`](./moderation), or `undefined` if they are not in the server | |
| `channel` | [`Channel`](./servers#channels) | `channelTypes` |
| `role` | [`Role`](./servers#roles) | |
| `mentionable` | `User` or `Role` | |
| `attachment` | Discord's attachment object | |

### Choices

```ts
size: {
  type: "string",
  description: "Pick a size",
  required: true,
  choices: ["small", { name: "Extra large", value: "xl" }],
}
```

The handler receives `"small" | "xl"`.

### Suggestions while typing

```ts
const cities = ["Amsterdam", "Berlin", "Cairo"];

client.command({
  name: "weather",
  description: "Check the weather",
  options: {
    city: {
      type: "string",
      description: "City",
      required: true,
      autocomplete: (text) => cities.filter((city) => city.startsWith(text)),
    },
  },
  run: (interaction, { city }) => interaction.reply(`Looking up ${city}`),
});
```

Discord shows up to 25 suggestions. Users can still type something else, so check the value.

## Subcommands

Put spaces in the name. Aypa groups them for Discord.

```ts
client.command({
  name: "tag add",
  description: "Add a tag",
  run: addTag,
});

client.command({
  name: "tag remove",
  description: "Remove a tag",
  run: removeTag,
});
```

## Right-click commands

These appear under **Apps** when you right-click a user or a message:

```ts
client.command({
  type: "user",
  name: "Show avatar",
  run: (interaction, user) => interaction.reply(user.avatarURL),
});
```

Use `type: "message"` to receive a `Message` instead.

## Who can use a command

| Setting | Effect |
| --- | --- |
| `defaultMemberPermissions` | Permissions a member needs, such as `["ManageMessages"]`. Server admins can change this. |
| `guildOnly` | Hides the command in direct messages |
| `nsfw` | Limits the command to age-restricted channels |

```ts
client.command({
  name: "cleanup",
  description: "Delete recent messages",
  defaultMemberPermissions: ["ManageMessages"],
  guildOnly: true,
  run: cleanUp,
});
```
