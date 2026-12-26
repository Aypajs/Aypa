# Large bots

Discord splits large bots over several connections, called shards. A bot in more than 2,500 servers
has to use them. Aypa does this for you: `connect()` asks Discord how many connections the bot needs
and opens them.

Your code stays the same. `client.guilds`, events, [waiting](./waiting) and
[`setStatus()`](./status) cover all connections, and `ready` is emitted when all of them are ready.

## Starting takes longer

Discord lets most bots open one connection every 5 seconds, so a bot with 10 connections takes about
50 seconds to start. Events from connections that are already open arrive during that time.

Each connection reconnects by itself. `disconnect` tells you which one was lost:

```ts
client.on("disconnect", ({ shard, reason, reconnecting }) => {
  console.log(`Connection ${shard} was lost: ${reason}`, { reconnecting });
});
```

If one connection fails in a way that cannot be fixed, such as a token that was reset, all of them
close and you get an `error`.

## Choosing the number yourself

```ts
import { Client } from "aypa";

const client = new Client(process.env.BOT_TOKEN, {
  intents: ["guilds"],
  shards: 4,
});
```

This also works for small bots, so you can try it out. The number does not change while the bot runs.
If the bot outgrows it, Discord closes the connection, and with the default, `"auto"`, a restart is
enough to fix it.

## Several processes

All connections share one process, and so one processor core. If that is not enough, start your bot
several times and give each process a part of the connections:

```ts
import { Client } from "aypa";

const client = new Client(process.env.BOT_TOKEN, {
  intents: ["guilds"],
  shards: { total: 8, ids: [0, 1, 2, 3] },
});
```

The second process would use `ids: [4, 5, 6, 7]`. Keep in mind that:

- `client.guilds` and events only cover the servers of that process. Direct messages go to connection 0.
- The processes do not know about each other. Start them one after another, once the previous one is
  ready, so that they stay within Discord's login limits.
- They also share the bot's limit of 50 requests per second. If they reach it together, Discord asks
  them to wait, and Aypa does so.
