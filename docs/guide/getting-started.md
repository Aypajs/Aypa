# Getting started

This page takes you from an empty folder to a bot that answers a slash command.

You need [Node.js](https://nodejs.org) 22.12 or newer, or 22.18 for a bot in TypeScript.

## 1. Create the bot on Discord

1. Open the [Discord developer portal](https://discord.com/developers/applications) and create an application.
2. On the **Bot** page, press **Reset Token** and copy the token.
3. On the **Installation** page, add the `bot` and `applications.commands` scopes, then open the install link to add the bot to your server.

::: danger Keep your token secret
Anyone with the token controls your bot. Never put it in your code or commit it.
:::

## 2. Make the project

The starter makes a bot with folders for commands and events, in JavaScript or TypeScript:

::: code-group

```sh [yarn]
yarn create aypa my-bot
```

```sh [npm]
npm create aypa@latest my-bot
```

```sh [pnpm]
pnpm create aypa my-bot
```

```sh [bun]
bun create aypa my-bot
```

:::

It asks a few questions, and whether you want extras:

| Extra | What you get |
| --- | --- |
| Moderation | `/ban`, `/kick`, `/timeout` and `/clear` |
| Welcome | A greeting for new members. Needs the **Server Members Intent**. |
| Music | `/play`, `/skip`, `/pause`, `/queue` and `/stop`. Needs [FFmpeg](https://ffmpeg.org/download.html). |
| Tickets | `/tickets` sends a button. Members press it to write to your team in a private thread. |
| Reminders | `/remind` and `/reminders`, also after a restart. Needs Node.js 22.13. |
| Levels | Members get points for writing. `/rank` and `/leaderboard` show them. Needs Node.js 22.13. |
| Roles | `/roles` lets members pick their own roles with buttons or a menu. Needs Node.js 22.13. |
| Giveaways | `/giveaway` lets people join with a button, and draws the winners on time. Needs Node.js 22.13. |
| Logs | Writes deleted and edited messages, joins, leaves and bans to a channel. Needs Node.js 22.13, the **Server Members Intent** and the **Message Content Intent**. |

[Ready-made extras](./extras) has more about each of them, and you can add them later too.

Then put your token in the `.env` file and start the bot with the command it shows. Type `/ping` in your server and the bot
answers. `/help` lists the other commands.

While you work on the bot, run `yarn dev`, or `npm run dev`. It [swaps the files](./reloading) that you change. Add commands,
events and more with `yarn aypa add`, or `npx aypa add` with npm. [Commands in files](./folders) explains the folders.

## Or start from scratch

::: code-group

```sh [yarn]
yarn add aypa
```

```sh [npm]
npm install aypa
```

```sh [pnpm]
pnpm add aypa
```

```sh [bun]
bun add aypa
```

:::

Put your token in a file named `.env`, and add that file to `.gitignore`:

```sh
BOT_TOKEN=your-token-here
```

Then create `bot.mjs`:

```js
import { Client } from "aypa";

const client = new Client(process.env.BOT_TOKEN, {
  intents: ["guilds"],
});

client.command({
  name: "ping",
  description: "Check that the bot is alive",
  async run(interaction) {
    await interaction.reply("Pong!");
  },
});

client.on("error", console.error);

await client.connect();
await client.syncCommands();
console.log(`${client.user.tag} is online`);
```

`syncCommands()` shows your commands on Discord. It only sends something when they have changed.

Run it:

```sh
node --env-file=.env bot.mjs
```

Type `/ping` in your server and the bot answers.

## Next steps

- Coming from another library? See [Moving from Discord.js](./from-discord-js).
- Add options and subcommands to your [slash commands](./commands).
- Give each command [its own file](./folders).
- Add [buttons and menus](./components) to a message.
- React to [events](./events) such as new messages.
- [Test](./testing) your bot, [save data](./databases) and put it [online](./hosting).
- Something does not work? See [Common mistakes](./common-mistakes).
