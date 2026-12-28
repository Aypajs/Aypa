# create-aypa

Start a new Discord bot with [Aypa](https://www.npmjs.com/package/aypa).

```sh
yarn create aypa
npm create aypa@latest
pnpm create aypa
bun create aypa
```

It asks a few questions and makes a bot that you can run right away:

```
my-bot/
  src/
    bot.ts
    client/client.ts
    commands/general/PingCommand.ts, HelpCommand.ts, RollCommand.ts
    events/ReadyEvent.ts, ErrorEvent.ts
    utils/checks.ts
  test/bot.test.ts
  aypa.json
  .env
```

You can add moderation commands, a greeting for new members, music, support tickets, reminders, levels, roles to pick, giveaways and
logs. Later, `yarn aypa add`
makes more files in the right place, `yarn dev` runs the bot and swaps the files that you change, and `yarn test`
tries the bot without Discord. If something does not work, `yarn aypa doctor` finds out why.

To answer in advance:

```sh
yarn create aypa my-bot --ts --extras moderation,music --install
npm create aypa@latest my-bot -- --js --extras none
```

| Option | Meaning |
| --- | --- |
| `--ts`, `--js` | The language |
| `--extras` | `moderation`, `welcome`, `music`, `tickets`, `reminders`, `levels`, `roles`, `giveaways` and `logs` with commas between them, or `none` |
| `--manager` | `yarn`, `npm`, `pnpm` or `bun` |
| `--add` | Adds extras to the bot in this folder, instead of making a new one |
| `--install`, `--no-install` | Whether to install the packages right away |

You need Node.js 22.12 or newer, or 22.18 for TypeScript. Reminders, levels, roles, giveaways and logs need 22.13. See the
[guide](https://aypajs.github.io/Aypa/guide/getting-started) for how to get a bot token.

## License

[MIT](LICENSE)
