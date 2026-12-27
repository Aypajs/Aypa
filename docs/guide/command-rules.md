# Cooldowns and checks

Rules that decide whether a command runs, so your handler only has to do its job.

## Cooldowns

```ts
client.command({
  name: "daily",
  description: "Collect your daily coins",
  cooldown: 60,
  run: (interaction) => interaction.reply("You got 100 coins!"),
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
Cooldowns are kept in memory, so they start over when the bot restarts.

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

::: tip Permissions
To limit a command to people with a Discord permission, use
[`defaultMemberPermissions`](./commands#who-can-use-a-command). Discord then hides the command from
everyone else.
:::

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
