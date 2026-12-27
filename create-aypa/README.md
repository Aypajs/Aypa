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

You can add moderation commands, a greeting for new members, and music. Later, `yarn aypa add command` and
`yarn aypa add event` make more files in the right place, and `yarn test` tries your bot without Discord.

To answer in advance:

```sh
yarn create aypa my-bot --ts --extras moderation,music --install
npm create aypa@latest my-bot -- --js --extras none
```

| Option | Meaning |
| --- | --- |
| `--ts`, `--js` | The language |
| `--extras` | `moderation`, `welcome` and `music` with commas between them, or `none` |
| `--manager` | `yarn`, `npm`, `pnpm` or `bun` |
| `--install`, `--no-install` | Whether to install the packages right away |

You need Node.js 22.12 or newer, or 22.18 for TypeScript. See the
[guide](https://aypajs.github.io/Aypa/guide/getting-started) for how to get a bot token.

## License

[MIT](LICENSE)
