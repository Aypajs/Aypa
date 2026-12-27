# Web mode

Normally a bot keeps a connection to Discord open. Discord can also send commands, clicks and forms to
a web address of your bot instead. That suits hosts that only run your code when there is something to
do.

| | Connection | Web mode |
| --- | --- | --- |
| Commands, buttons, menus and forms | Yes | Yes |
| Sending messages, managing servers | Yes | Yes |
| [Events](./events), such as new messages and members | Yes | No |
| `client.guilds` and `client.channels` | Yes | Empty. Use `fetchGuild()` and `fetchChannel()`. |
| The bot shows as online | Yes | No |

## Start a web server

```ts
import { Client } from "aypa";

const client = new Client(process.env.BOT_TOKEN, { publicKey: process.env.PUBLIC_KEY });
client.on("error", console.error);

client.command({
  name: "ping",
  description: "Check if the bot is awake",
  run: (interaction) => interaction.reply("Pong!"),
});

await client.listen(3000);
```

1. Copy the **Public Key** from **General Information** in the
   [developer portal](https://discord.com/developers/applications) to `PUBLIC_KEY`.
2. Start the bot, and make it reachable from the internet with an `https://` address.
3. Enter that address as **Interactions Endpoint URL** in the same place. Discord checks it when you
   save, so the bot has to be running.

Every request is checked with your public key, and refused if it does not come from Discord. You
publish commands with [`syncCommands()`](./commands#publish-your-commands) as always. `client.close()`
stops the server.

::: warning It is one or the other
While an endpoint URL is set, Discord sends no commands, clicks or forms over a connection. Clear the
field to go back.
:::

## With your own web server

`handleRequest()` takes a standard `Request` and returns a `Response`:

```ts
import { Client } from "aypa";

const client = new Client(process.env.BOT_TOKEN, { publicKey: process.env.PUBLIC_KEY });

export const POST = (request: Request) => client.handleRequest(request);
```

- **Pass the request on untouched.** The check needs the body exactly as Discord sent it, so it fails
  if a body parser has already read or changed it.
- **Hosts that stop after the answer:** the response goes out as soon as the person has a first answer,
  which can be before your handler is done. If your host has a `waitUntil` function, pass it on:
  `client.handleRequest(request, { waitUntil })`.
- **Waiting needs one running program.** [`pages()`, `confirm()`, `askForm()` and `waitForClick()`](./waiting)
  remember what they wait for in memory. If your host starts a new copy for every request, use
  [`client.component()`](./components#handling-presses) and `client.modal()` instead.

Aypa is tested on Node.js. Other platforms may work, but are not tested.
