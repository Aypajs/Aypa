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
await client.connect();
await client.syncCommands();
```

Aypa compares your commands with those on Discord and only sends them if something is different, so you
can do this on every start. It returns whether there was a change.

To try commands in one server first, use `syncCommands({ guildId: "SERVER_ID" })`. Do not sync the same
commands both ways, or that server shows them twice. If it already does, remove the ones that are only
there:

```ts
await client.clearCommands({ guildId: "SERVER_ID" });
```

::: warning Other commands are removed
Commands on Discord that you have not registered are removed. If several programs share one bot, sync
from the one that knows all commands.
:::

### Remove your commands

Discord saves the commands, so they stay when the bot stops. Until it runs again, people who use one see that the application
did not respond. To remove them:

```ts
await client.clearCommands({ guildId: "SERVER_ID" }); // from one server
await client.clearCommands(); // those that are everywhere
```

The next `syncCommands()` brings them back.

## Mention a command

People can click a mentioned command to use it:

```ts
const tag = await client.mentionCommand("tag add");
await client.sendMessage("CHANNEL_ID", `Make your own tag with ${tag}`);
```

For a command that is only in one server, add `{ guildId: "SERVER_ID" }`.

## Option types

| Type | Your handler gets | Extra settings |
| --- | --- | --- |
| `string` | `string` | `choices`, `autocomplete`, `minLength`, `maxLength` |
| `integer`, `number` | `number` | `choices`, `autocomplete`, `min`, `max` |
| `boolean` | `boolean` | |
| `user` | `User` | |
| `member` | [`Member`](./moderation), or `undefined` if they are not in the server | |
| `channel` | [`Channel`](./servers#channels) | `channelTypes`, such as `["text", "forum"]` |
| `role` | [`Role`](./servers#roles) | |
| `mentionable` | `User` or `Role` | |
| `attachment` | Discord's attachment object | `fileTypes`, as in [forms](./forms#menus-and-files) |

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

Discord shows `/tag` as the description of both together. Write your own with `commandGroup()`:

```ts
client.commandGroup({ name: "tag", description: "Texts that you saved" });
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

## Translations

Show commands in each user's own language. `description` is used for all other languages.

```ts
client.command({
  name: "roll",
  description: "Roll a dice",
  nameTranslations: { de: "würfeln", fr: "lancer" },
  descriptionTranslations: { de: "Einen Würfel werfen", fr: "Lancer un dé" },
  options: {
    sides: {
      type: "integer",
      description: "How many sides",
      nameTranslations: { de: "seiten" },
    },
  },
  run: (interaction, { sides = 6 }) => interaction.reply(`${1 + Math.floor(Math.random() * sides)}`),
});
```

Your handler always gets the original names. Choices can have `nameTranslations` too. For
subcommands, translate every part of the name: `"tag add"` becomes `"etikett neu"`.

To answer in the user's language too, keep all texts in [one place](./languages).

## Commands that work everywhere

People can add a bot to their own account instead of a server. With `userInstall`, they can then use
the command in every server, direct message and group chat:

```ts
client.command({
  name: "coin",
  description: "Flip a coin",
  userInstall: true,
  run: (interaction) => interaction.reply(Math.random() < 0.5 ? "Heads" : "Tails"),
});

await client.syncCommands();
```

Turn on **User Install** for your bot in the [developer portal](https://discord.com/developers/applications)
under **Installation**, and share the install link from that page. This only works for commands synced
without a `guildId`.

::: warning The bot may not be in the server
Then `interaction.guild` and `interaction.channel` are `null`, and the bot cannot use
`client.sendMessage()` there. Answer with the interaction itself: `reply()`, `editReply()` and up to
five `followUp()` messages.
:::

## Who can use a command

| Setting | Effect |
| --- | --- |
| `defaultMemberPermissions` | Permissions a member needs, such as `["ManageMessages"]`. Server admins can change this. |
| `guildOnly` | Hides the command in direct messages |
| `nsfw` | Limits the command to age-restricted channels |
| `userInstall` | Lets people use it [everywhere](#commands-that-work-everywhere) |
| `typed` | People can also [write the command](./typed-commands) as a message |
| `ownerOnly`, `botPermissions`, `cooldown`, `checks` | Your [own rules](./command-rules) |

```ts
client.command({
  name: "cleanup",
  description: "Delete recent messages",
  defaultMemberPermissions: ["ManageMessages"],
  guildOnly: true,
  run: cleanUp,
});
```

The admins of a server can change who may use a command, under **Integrations** in the server settings. This is how you see
what they chose:

```ts
for (const { commandId, permissions } of await client.fetchCommandPermissions("SERVER_ID")) {
  for (const { type, id, allowed } of permissions) {
    console.log(commandId ?? "all commands", type, id, allowed ? "allowed" : "denied");
  }
}
```

`type` is `"role"`, `"user"` or `"channel"`. Only admins can change this, and not the bot.
