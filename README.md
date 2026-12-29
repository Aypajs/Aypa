<div align="center">

<br />

<a href="https://www.npmjs.com/package/aypa"><img src="docs/logo.svg" width="440" alt="Aypa" /></a>

<br />
<br />

<a href="https://www.npmjs.com/package/aypa"><img src="https://img.shields.io/npm/v/aypa" alt="npm version" /></a>
<a href="https://www.npmjs.com/package/aypa"><img src="https://img.shields.io/npm/dt/aypa" alt="npm downloads" /></a>
<a href="LICENSE"><img src="https://img.shields.io/npm/l/aypa" alt="License" /></a>

<p>A fast, lightweight and fully typed Discord API library for Node.js.</p>

</div>

- **Lightweight:** a small package built on what Node.js already includes.
- **Reliable:** handles rate limits, reconnects and session resuming for you.
- **Typed:** written in TypeScript, with types for every option and event.
- **Flexible:** reach any Discord endpoint or event, even ones Aypa has no helper for.

## Start a new bot

```sh
yarn create aypa     # or: npm create aypa@latest, pnpm create aypa, bun create aypa
```

This makes a bot in JavaScript or TypeScript, with folders for commands and events. Pick
[extras](https://aypajs.github.io/Aypa/guide/extras) such as moderation, music, tickets, levels or giveaways. Then:

| Command | What it does |
| --- | --- |
| `yarn dev` | Runs the bot, and swaps the files that you change |
| `yarn test` | Tries it without Discord |
| `yarn aypa add` | Adds commands, events, tasks and extras |
| `yarn aypa doctor` | Finds out why something does not work |

[Getting started](https://aypajs.github.io/Aypa/guide/getting-started) shows how to get a token. Coming from
[Discord.js](https://aypajs.github.io/Aypa/guide/from-discord-js) or [Eris](https://aypajs.github.io/Aypa/guide/from-eris)? See what is
different, and [how fast each one is](https://aypajs.github.io/Aypa/guide/benchmark).

## Add it to a project

Requires Node.js 22.12 or newer.

```sh
yarn add aypa     # or: npm install aypa, pnpm add aypa, bun add aypa
```

```ts
import { Client } from "aypa";

const client = new Client(process.env.BOT_TOKEN, { intents: ["guilds"] });

client.command({
  name: "roll",
  description: "Roll a dice",
  options: {
    sides: { type: "integer", description: "How many sides", required: true, min: 2 },
  },
  async run(interaction, { sides }) {
    await interaction.reply(`You rolled ${1 + Math.floor(Math.random() * sides)}`);
  },
});

client.on("error", console.error);

await client.connect();
await client.syncCommands();
```

The option values are typed for you: `sides` is a `number` here. Always listen to `error`, because Node.js stops
when nobody does. CommonJS works too: `const { Client } = require("aypa")`.

## What it can do

| | Guides |
| --- | --- |
| **Commands** | [Slash commands](https://aypajs.github.io/Aypa/guide/commands), [typed commands](https://aypajs.github.io/Aypa/guide/typed-commands), [files and folders](https://aypajs.github.io/Aypa/guide/folders), [cooldowns and checks](https://aypajs.github.io/Aypa/guide/command-rules), [languages](https://aypajs.github.io/Aypa/guide/languages) |
| **Answers** | [Buttons and menus](https://aypajs.github.io/Aypa/guide/components), [forms](https://aypajs.github.io/Aypa/guide/forms), [questions and pages](https://aypajs.github.io/Aypa/guide/waiting), [layouts](https://aypajs.github.io/Aypa/guide/layouts), [polls](https://aypajs.github.io/Aypa/guide/polls) |
| **Servers** | [Moderation](https://aypajs.github.io/Aypa/guide/moderation), [AutoMod](https://aypajs.github.io/Aypa/guide/automod), [channels and roles](https://aypajs.github.io/Aypa/guide/servers), [forums](https://aypajs.github.io/Aypa/guide/forums), [events and invites](https://aypajs.github.io/Aypa/guide/server-tools), [setup](https://aypajs.github.io/Aypa/guide/server-setup) |
| **Voice** | [Voice channels](https://aypajs.github.io/Aypa/guide/voice), [playing audio](https://aypajs.github.io/Aypa/guide/audio), [stickers and sounds](https://aypajs.github.io/Aypa/guide/expressions) |
| **Running it** | [Testing](https://aypajs.github.io/Aypa/guide/testing), [tasks](https://aypajs.github.io/Aypa/guide/tasks), [saving](https://aypajs.github.io/Aypa/guide/saving), [errors](https://aypajs.github.io/Aypa/guide/errors), [hosting](https://aypajs.github.io/Aypa/guide/hosting), [large bots](https://aypajs.github.io/Aypa/guide/sharding) |
| **More** | [Webhooks](https://aypajs.github.io/Aypa/guide/webhooks), [web mode](https://aypajs.github.io/Aypa/guide/web), [plugins](https://aypajs.github.io/Aypa/guide/plugins), [shops](https://aypajs.github.io/Aypa/guide/shop), [any Discord endpoint](https://aypajs.github.io/Aypa/guide/rest) |

## Links

- [Documentation](https://aypajs.github.io/Aypa/), also as [plain text](https://aypajs.github.io/Aypa/llms.txt) for AI assistants
- [Examples](https://github.com/Aypajs/Aypa/tree/main/examples)
- [Changelog](https://github.com/Aypajs/Aypa/releases) and [what stays the same between versions](https://aypajs.github.io/Aypa/guide/versions)
- [Issues](https://github.com/Aypajs/Aypa/issues), [contributing](CONTRIBUTING.md) and [security](SECURITY.md)

## License

[MIT](LICENSE)
