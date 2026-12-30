# Rules for commands

Rules that decide whether a command runs, so your handler only has to do its job.

## Cooldowns

```ts
client.command({
  name: "meme",
  description: "Show a random meme",
  cooldown: 60,
  run: (interaction) => interaction.reply("https://example.com/meme.png"),
});
```

Each person can now use the command once every 60 seconds. If they try sooner, they see a private
message with the time they can use it again.

Share the cooldown with everyone in a channel or server with `per`:

```ts
client.command({
  name: "announce",
  description: "Post an announcement",
  cooldown: { seconds: 300, per: "guild" },
  run: (interaction) => interaction.reply("Big news!"),
});
```

`per` is `"user"`, `"channel"` or `"guild"`. In direct messages, `"guild"` counts per person.

With `uses`, people can use the command a few times before they have to wait. This allows 3 times a minute, counted from
the first use: `cooldown: { seconds: 60, uses: 3 }`.

::: warning Rewards once a day
Cooldowns are kept in memory, so they start over when the bot restarts. Save the time in a database for a daily reward, as
in the [daily.mjs](https://github.com/Aypajs/Aypa/blob/main/examples/daily.mjs) example.
:::

## Permissions

```ts
client.command({
  name: "lock",
  description: "Stop everyone from writing here",
  guildOnly: true,
  defaultMemberPermissions: ["ManageChannels"],
  botPermissions: ["ManageRoles"],
  run: (interaction) => interaction.reply("Locked."),
});
```

- `defaultMemberPermissions` is for people. Discord hides the command from everyone else, and the admins of a server can
  [change it](./commands#who-can-use-a-command).
- `botPermissions` is for the bot. If something is missing in the channel, the person sees what, and the command does not run.

## Only for you

```ts
client.command({
  name: "restart",
  description: "Restart the bot",
  ownerOnly: true,
  async run(interaction) {
    await interaction.reply({ content: "See you soon!", ephemeral: true });
    await client.close();
  },
});
```

`ownerOnly` lets the owner of the bot use the command, and the members of its team except the read-only ones. Others
still see it in Discord, but they get a private message instead. Everywhere else, ask with `await client.isOwner(userId)`.

## Categories

`category` is only for you, for example to sort the commands in `/help`. `client.commands` lists every command with its
`name`, `description` and `category`:

```ts
const general = client.commands.filter((command) => command.category === "general");
console.log(general.map(({ name, description }) => `/${name}: ${description}`).join("\n"));
```

## Checks

A check is a function that returns `true` if the command may run, or a text that tells the person why
not. You can use the same check for many commands:

```ts
import type { CommandCheck } from "aypa";

const isDJ: CommandCheck = (interaction) =>
  interaction.member?.roleIds.includes("DJ_ROLE_ID") || "You need the DJ role.";

client.command({
  name: "skip",
  description: "Skip this song",
  checks: [isDJ],
  run: (interaction) => interaction.reply("Skipped."),
});
```

Return `false` to use a standard text. Checks can be `async`, run in order, and stop at the first one
that does not return `true`. A refused command does not start its cooldown.

Discord expects an answer within 3 seconds, and that includes your checks.

### For every command

Give checks to the client, for example so that some people cannot use any command:

```ts
import { Client } from "aypa";
import { storage } from "aypa/storage";

const blocked = storage("blocked", { reason: "" });

const client = new Client(process.env.BOT_TOKEN, {
  intents: ["guilds"],
  checks: [({ user }) => !blocked.has(user.id) || "You cannot use this bot."],
});
```

They also count for [typed commands](./typed-commands), but not for buttons and forms.

The order is `ownerOnly`, `botPermissions`, the `checks` of the client, those of the command, and then the cooldown.

## Telling people what went wrong

Throw a `UserError` anywhere in a command, button, menu or form handler to stop and show its message
to the person, and only to them:

```ts
import { UserError } from "aypa";

client.command({
  name: "divide",
  description: "Divide two numbers",
  options: {
    a: { type: "number", description: "First number", required: true },
    b: { type: "number", description: "Second number", required: true },
  },
  async run(interaction, { a, b }) {
    if (b === 0) throw new UserError("You cannot divide by zero.");
    await interaction.reply(String(a / b));
  },
});
```

After [`askForm()`](./forms#asking-and-carrying-on), reply to the form yourself instead of throwing.

A `UserError` does not reach the `error` event, because nothing is broken. All
[other errors](./errors#errors-in-your-handlers) do.
