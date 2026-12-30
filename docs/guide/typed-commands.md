# Typed commands

Let people also use a command by writing a normal message:

```ts
import { Client } from "aypa";

const client = new Client(process.env.BOT_TOKEN, {
  intents: ["guilds", "guildMessages", "messageContent"],
  prefix: "!",
});

client.command({
  name: "roll",
  description: "Roll a dice",
  typed: true,
  options: { sides: { type: "integer", description: "How many sides", required: true } },
  run: (interaction, { sides }) => interaction.reply(`You rolled ${1 + Math.floor(Math.random() * sides)}`),
});
```

Now `/roll` and `!roll 6` do the same. Only commands with `typed: true` can be written, and other bots cannot use them.

You need the `messageContent` intent, and **Message Content Intent** turned on in the
[developer portal](https://discord.com/developers/applications).

## Without that intent

People can mention the bot instead, with or without a prefix: `@YourBot roll 6`. Discord always shows a bot the messages that
mention it, so leave out `prefix` and `messageContent`:

```ts
import { Client } from "aypa";

const client = new Client(process.env.BOT_TOKEN, { intents: ["guilds", "guildMessages"] });
```

For direct messages, add `directMessages`.

## Writing the options

Options are written in their order, with the required ones first. When something is missing or wrong, the bot explains how to use
the command.

| Option | People write |
| --- | --- |
| `string` | One word, or more in quotes: `"two words"`. If it comes last, everything that is left |
| `integer`, `number` | `6`, `1.5` |
| `boolean` | `yes` or `no` |
| `user`, `member`, `role`, `channel`, `mentionable` | A mention, or the ID |
| `attachment` | A file with the message |

For `choices`, people write the name. There are no suggestions while they type, so `autocomplete` is not used.

Subcommands work as well: `!tag add hello`.

## Other names

```ts
client.command({
  name: "play",
  description: "Play a song",
  typed: true,
  aliases: ["p"],
  options: { song: { type: "string", description: "Which song", required: true } },
  run: (interaction, { song }) => interaction.reply(`Playing ${song}`),
});
```

Now `!p` does the same as `!play`. Discord has no such names for slash commands, so there it stays `/play`. The
[translations](./commands#translations) of the name can be typed as well.

## A prefix for each server

`prefix` can be a function. It gets the message, and returns the prefix, or `null` for none:

```ts
import { Client } from "aypa";
import { storage } from "aypa/storage";

const settings = storage("settings", { prefix: "!" });

const client = new Client(process.env.BOT_TOKEN, {
  intents: ["guilds", "guildMessages", "messageContent"],
  prefix: (message) => (message.guildId ? settings.get(message.guildId).prefix : "!"),
});
```

## What is different

Everyone sees a message, and Discord does not know that it is a command.

- **Nothing private.** `ephemeral` replies fail with an error, so that nothing private is shown by accident. The same goes for forms,
  Activities and `interaction.purchases`. Leave `typed` out for commands that need these.
- **Rules still count.** Aypa checks `guildOnly`, `nsfw` and `defaultMemberPermissions` itself, and your
  [own rules](./command-rules) work the same. People cannot get around a cooldown by typing.
- **Settings of server admins do not count.** What they change in **Server Settings → Integrations** is only for slash commands.
- **The language is that of the server,** because Discord does not tell which one the person uses.
- **`interaction.defer()`** shows that the bot is typing.

`interaction.message` is the message, or `null` for a slash command:

```ts
client.command({
  name: "secret",
  description: "Only for you",
  typed: true,
  async run(interaction) {
    if (interaction.message) await interaction.reply("Use /secret, so that only you see the answer.");
    else await interaction.reply({ content: "It is 42", ephemeral: true });
  },
});
```

In [tests](./testing), write a message: `await bot.message("!roll 6")`.
