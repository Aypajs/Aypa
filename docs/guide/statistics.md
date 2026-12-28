# Statistics

`commandRun` tells you about every command after it is done, slash commands and [typed ones](./typed-commands):

```ts
client.on("commandRun", ({ name, result, duration }) => {
  console.log(`${name}: ${result} after ${Math.round(duration)} ms`);
});
```

| | |
| --- | --- |
| `name` | The command, such as `"tag add"` |
| `type` | `"slash"`, `"user"` or `"message"` |
| `typed` | Whether someone typed it as a message |
| `result` | `"done"`, `"refused"` or `"failed"` |
| `error` | Why it was refused or failed |
| `answeredAfter` | Milliseconds until the person had a first answer. `null` if there was none |
| `duration` | Milliseconds until the command was done |
| `interaction` | Who used it, and where |

`"refused"` means that a [rule](./command-rules) or a `UserError` said no. `"failed"` is a mistake in the bot, which also goes to
the [`error` event](./errors). Commands that wait for a click count that time too.

## Count your commands

With [`aypa/storage`](./saving), the numbers are still there after a restart:

```ts
import { storage } from "aypa/storage";

const usage = storage("usage", { count: 0, failed: 0 });

client.on("commandRun", ({ name, result }) => {
  usage.update(name, ({ count, failed }) => ({ count: count + 1, failed: failed + (result === "failed" ? 1 : 0) }));
});

client.command({
  name: "usage",
  description: "Show which commands people use most",
  ownerOnly: true,
  run: (interaction) => {
    const lines = usage.list({ sortBy: "count", limit: 10 }).map(({ ids: [name], value }) => `/${name}: ${value.count}`);
    return interaction.reply({ content: lines.join("\n") || "Nothing yet.", ephemeral: true });
  },
});
```

Discord expects a first answer within 3 seconds. If `answeredAfter` comes close to 3000, start the command with
`interaction.defer()`.
