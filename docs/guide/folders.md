# Commands in files

When your bot grows, give each command and each event its own file. `yarn create aypa` sets this up for you:

```
src/
  bot.ts
  client/
    client.ts
  commands/
    general/
      PingCommand.ts
    moderation/
      BanCommand.ts
  events/
    ReadyEvent.ts
  utils/
    checks.ts
```

`load()` finds all files in the folders:

```ts
import { Client } from "aypa";

const client = new Client(process.env.BOT_TOKEN, { intents: ["guilds"] });

await client.load(new URL("./commands", import.meta.url), new URL("./events", import.meta.url));
await client.connect();
await client.syncCommands();
```

## Commands

```ts
// src/commands/moderation/BanCommand.ts
import { command } from "aypa";

export default command({
  name: "ban",
  category: "moderation",
  description: "Ban a member",
  guildOnly: true,
  defaultMemberPermissions: ["BanMembers"],
  botPermissions: ["BanMembers"],
  options: {
    member: { type: "member", description: "Who to ban", required: true },
  },
  async run(interaction, { member }) {
    if (!member || !interaction.member?.outranks(member)) return interaction.reply("You can't ban them.");
    await member.ban();
    await interaction.reply(`${member} was banned.`);
  },
});
```

`command()` takes the same as [`client.command()`](./commands), and knows the types of your options too. Use
`interaction.client` to reach the bot.

## Events

```ts
// src/events/MemberAddEvent.ts
import { event } from "aypa";

export default event({
  name: "memberAdd",
  async run(client, member) {
    const channelId = member.guild?.systemChannelId;
    if (channelId) await client.sendMessage(channelId, `Welcome ${member}!`);
  },
});
```

`run` gets the client first, and then what the [event](./events) brings. Set `once: true` to run only the first time.

## Buttons and forms

A file can also export a list, so that a command and its buttons stay together:

```ts
// src/commands/general/TicketCommand.ts
import { button, command, component, row } from "aypa";

export default [
  command({
    name: "ticket",
    description: "Get help",
    async run(interaction) {
      await interaction.reply({ components: [row(button({ id: "ticket:open", label: "Open a ticket" }))] });
    },
  }),

  component("ticket:open", (interaction) => interaction.reply("We are on our way!")),
];
```

`form()` does the same for [forms](./forms), and `task()` for [tasks](./tasks).

## Add files with one command

In a bot from `yarn create aypa`, this asks what you want to add, and puts the file in the right place:

::: code-group

```sh [yarn]
yarn aypa add
```

```sh [npm]
npx aypa add
```

:::

Choose with the arrow keys, and type to search in long lists. You can also answer in advance:
`yarn aypa add command ban --category moderation`.

| Command | What it adds |
| --- | --- |
| `aypa add command` | A slash command |
| `aypa add event` | One or more [events](./events) |
| `aypa add task` | Something that happens at [certain times](./tasks) |
| `aypa add button` | A command that sends a [button](./components), and what the button does |
| `aypa add form` | A command that opens a [form](./forms), and what happens with the answers |
| `aypa add menu` | A [right-click command](./commands), with `--on user` or `--on message` |
| `aypa add language` | A copy of your main language to [translate](./languages) |
| `aypa add extra` | [Ready-made parts](./extras), such as moderation, tickets, giveaways or logs |

It never replaces a file. If you have to change something in one of yours, it says what. Only a task adds its folder to `src/bot` and
the test by itself.

The language comes from `aypa.json`. In another project, add that file yourself:
`{ "language": "typescript", "packageManager": "yarn" }`.

## Anything else

A file can also export a function. It gets the client, and does whatever you want:

```js
// src/commands/ping.js
export default (client) => {
  client.command({
    name: "ping",
    description: "Check if the bot is awake",
    run: (interaction) => interaction.reply("Pong!"),
  });
};
```

## Change files while the bot runs

`yarn dev` swaps a file as soon as you save it. See [Reloading](./reloading).

## Which files are loaded

- All JavaScript and TypeScript files in the folders and their subfolders, in alphabetical order.
- Not files and folders that start with `_`. Use that to turn a command off, or for shared code.
- Not a `.ts` file with its compiled `.js` file next to it, because it would be loaded twice.

If a file fails, `load()` throws an error that names it, so the bot does not start with half of its
commands. A path as text, such as `client.load("./commands")`, is relative to the folder you start the
bot from. The `URL` in the example is always relative to your file.
