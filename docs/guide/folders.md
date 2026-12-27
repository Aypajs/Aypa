# Commands in folders

When your bot grows, give each command its own file and load the whole folder:

```
bot.mjs
commands/
  ping.mjs
  moderation/
    kick.mjs
```

```ts
import { Client } from "aypa";

const client = new Client(process.env.BOT_TOKEN, { intents: ["guilds"] });
client.on("error", console.error);

await client.load(new URL("./commands", import.meta.url));
await client.connect();
await client.syncCommands();
```

Each file exports a function as default. It gets the client, and registers what belongs together:

```js
// commands/ping.mjs
export default (client) => {
  client.command({
    name: "ping",
    description: "Check if the bot is awake",
    run: (interaction) => interaction.reply("Pong!"),
  });
};
```

Buttons, forms and events work the same way, so a feature can live in a single file. In TypeScript,
use the `Setup` type:

```ts
// commands/ticket.ts
import { button, row, type Setup } from "aypa";

export default ((client) => {
  client.command({
    name: "ticket",
    description: "Get help",
    run: (interaction) =>
      interaction.reply({ components: [row(button({ id: "ticket:open", label: "Open a ticket" }))] }),
  });

  client.component("ticket:open", (interaction) => interaction.reply("We are on our way!"));
}) satisfies Setup;
```

## Which files are loaded

- All JavaScript and TypeScript files in the folder and its subfolders, in alphabetical order.
- Not files and folders that start with `_`. Put shared code there, for example in `_helpers.mjs`.
- Not a `.ts` file with its compiled `.js` file next to it, because it would be loaded twice.

If a file fails, `load()` throws an error that names it, so the bot does not start with half of its
commands. A path as text, such as `client.load("./commands")`, is relative to the folder you start the
bot from. The `URL` in the example is always relative to your file.
