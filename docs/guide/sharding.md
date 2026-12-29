# Large bots

Most bots need nothing on this page. Aypa opens as many connections as the bot needs, and one process is enough for
a long time:

| Your bot | What to do |
| --- | --- |
| Up to 2,500 servers | Nothing |
| More than 2,500 servers | Nothing. Aypa opens [several connections](#several-connections) by itself |
| One processor core is busy all the time | Start [several processes](#several-processes) |
| It needs too much memory | [Remember less](#less-memory) |

In [our measurements](#measurements), a bot in 1,000 servers needed 41 MB for them and could receive about 20,000 messages
per second. What your own code does with them usually takes much longer.

## Several connections

Discord splits large bots over several connections, called shards. A bot in more than 2,500 servers has to use them.
`connect()` asks Discord how many the bot needs and opens them. Your code stays the same: `client.guilds`, events,
[waiting](./waiting) and [`setStatus()`](./status) cover all connections, and `ready` is emitted when all of them are ready.

Discord lets most bots open one connection every 5 seconds, so a bot with 10 connections takes about 50 seconds to start.
Events from connections that are already open arrive during that time.

You can also choose the number, for example to try it out with a small bot:

```ts
import { Client } from "aypa";

const client = new Client(process.env.BOT_TOKEN, {
  intents: ["guilds"],
  shards: 4,
});
```

It does not change while the bot runs. If the bot outgrows it, Discord closes the connection. With the default, `"auto"`,
a restart is enough to fix that.

## How the connections are doing

`client.latency` is how long Discord takes to answer, in milliseconds:

```ts
client.command({
  name: "ping",
  description: "Shows how fast the bot is",
  run: (interaction) => interaction.reply(`Discord answers after ${client.latency ?? "?"} ms`),
});
```

`client.connections` has the details:

```ts
for (const { id, state, latency, guildCount } of client.connections) {
  console.log(`Connection ${id} is ${state}: ${guildCount} servers, ${latency ?? "?"} ms`);
}
```

`state` is `"connecting"`, `"ready"` or `"reconnecting"`. Each connection reconnects by itself, and `disconnect` tells you
which one was lost:

```ts
client.on("disconnect", ({ shard, reason, reconnecting }) => {
  console.log(`Connection ${shard} was lost: ${reason}`, { reconnecting });
});
```

## Sending something over a connection

`guild.shard` is the connection that a server belongs to. Its `send()` takes anything that Discord
[accepts there](https://docs.discord.com/developers/events/gateway-events#send-events), exactly as Discord describes it. This one asks
since when people are in the voice channels, which `guild.fetchVoiceInfo()` does for you:

```ts
const guild = client.guilds.get("SERVER_ID")!;

// Start to wait first, so that the answer cannot be missed.
const answer = client.waitFor("raw", {
  seconds: 10,
  filter: (packet) => packet.t === "CHANNEL_INFO" && packet.d.guild_id === guild.id,
});
await guild.shard.send({ op: 43, d: { guild_id: guild.id, fields: ["voice_start_time"] } });

const packet = await answer;
if (packet?.t === "CHANNEL_INFO") console.log(packet.d.channels);
```

| `op` | What it does | Discord's answer | Easier with |
| --- | --- | --- | --- |
| `3` | Changes the bot's status for the servers of this connection | | [`client.setStatus()`](./status), for all servers |
| `4` | Joins, moves or leaves a voice channel | `VOICE_STATE_UPDATE` | [`channel.joinVoice()`](./voice) |
| `8` | Asks for members | `GUILD_MEMBERS_CHUNK` | [`guild.loadMembers()`](./servers) |
| `31` | Asks for the sounds of servers | `SOUNDBOARD_SOUNDS` | |
| `43` | Asks for the status and start time of voice channels | `CHANNEL_INFO` | [`guild.fetchVoiceInfo()`](./voice#channel-status) |

- It resolves when it was sent, and not when Discord has answered. If Discord wants you to wait longer, it answers with `RATE_LIMITED`.
- Discord disconnects bots that send more than 120 times in a minute. Aypa makes the rest wait, together with what it sends itself.
- It fails while the connection is lost, and if Discord would close the connection because of it: for more than 4096 bytes, and for logging
  in, resuming and heartbeats, which Aypa does.
- A server only gets answers over its own connection, so use the `shard` of the server that you ask about.

`guild.shard` also has the `id`, `state` and `latency` from the moment when you read it.

## If a connection fails

If one connection fails in a way that cannot be fixed, such as a token that was reset, all of them close and you get an
`error`.

## Several processes

A process uses one processor core for your code. To use more of them, make a second file next to the one with your bot, and
start that one instead:

```js
// start.js
import { startProcesses } from "aypa/processes";

await startProcesses(new URL("./bot.js", import.meta.url));
console.log("All processes are ready");
```

```sh
node --env-file=.env start.js
```

`bot.js` stays as it is. Aypa starts it several times and gives each process a part of the servers. The processes

- log in one after another, as Discord wants it,
- share the bot's limit of 50 requests per second,
- start again when they crash, while the others keep running,
- stop together, for example with Ctrl+C. Each can [close itself properly](./hosting#restarts-and-updates).

There is one process for every 4 connections, but not more than the computer has processor cores. To choose the number
yourself, use `{ processes: 2 }`. This also works with a small bot, so that you can try it.

All of them stop if one crashes six times in a row after it logged in, because Discord only allows a number of logins per
day. The same happens if Discord rejects the bot. The `error` event then tells you why:

```js
import { startProcesses } from "aypa/processes";

const processes = await startProcesses(new URL("./bot.js", import.meta.url), { processes: 2 });

processes.on("crash", ({ process: id, reason, restartsIn }) => {
  console.warn(`Process ${id} stopped, because ${reason}. It starts again in ${restartsIn} seconds`);
});
processes.on("error", (error) => {
  console.error(error);
  process.exitCode = 1;
});
```

### What changes for your bot

Each process only knows its own servers:

- `client.guilds` and events cover the servers of that process.
- Direct messages always go to the first one.
- Only one program can use a port. If the bot has a web server, start it with `if (client.processes.first)`.
- Variables are not shared. Keep what all of them need in a [database](./databases).
- Everything at the start happens in each process. Use `client.processes.first` for what should happen only once, such as
  a daily message. It is true in exactly one of them, and also in a bot with a single process:

```ts
if (client.processes.first) await client.syncCommands();
```

### Asking the other processes

Say what a process answers, and then ask all of them:

```ts
client.processes.answer("servers", () => client.guilds.size);

client.command({
  name: "stats",
  description: "Shows how large the bot is",
  async run(interaction) {
    const counts = await client.processes.ask<number>("servers");
    await interaction.reply(`I am in ${counts.reduce((sum, count) => sum + count, 0)} servers`);
  },
});
```

If you know the server, ask only the process that has it:

```ts
client.processes.answer("name", (guildId: string) => client.guilds.get(guildId)?.name);

const name = await client.processes.askGuild<string | undefined>("SERVER_ID", "name", "SERVER_ID");
```

This works the same in a bot with one process, so you can write it before you need it. Keep in mind that:

- Questions and answers are copied. Send IDs, texts, numbers, lists and plain objects, and not Aypa's own objects.
- If one process cannot answer, `ask()` fails and says which one and why. You never get an incomplete list.
- Processes that are still starting answer once they are ready. `ask()` waits up to 10 seconds, or as many as you set with
  `{ seconds: 30 }`.

### Updating without a long break

After you changed the code, restart the processes one after another. The servers of the others stay online:

```ts
client.command({
  name: "restart",
  description: "Starts the new version",
  async run(interaction) {
    if (!(await client.isOwner(interaction.user.id))) return;
    await interaction.reply({ content: "Restarting", ephemeral: true });
    client.processes.restart();
  },
});
```

If the new version fails before it logs in, for example because of a typing mistake, the others keep running the old one, and
Aypa tries again until you have repaired it. If it crashes after that, or Discord rejects it, such as for an intent that is
turned off, [all of them stop](#several-processes). So try updates before.

The number of connections stays the same. Start the whole program again when your bot has grown a lot.

### On several computers

Aypa does not connect computers with each other. You can still divide the connections by hand. Give every computer the same
`total` and its own `ids`, and start them one after another:

```ts
const client = new Client(process.env.BOT_TOKEN, {
  intents: ["guilds"],
  shards: { total: 8, ids: [0, 1, 2, 3] },
});
```

## Less memory

Turn off what your bot does not use:

```ts
const client = new Client(process.env.BOT_TOKEN, {
  intents: ["guilds", "guildMembers"],
  cache: {
    leaveOut: ["emojis", "stickers", "threads"],
    members: { limit: 200, filter: (member) => !member.user.bot },
  },
});
```

See [What Aypa remembers](./remembering#less-memory) for what that means. If the bot does not need `client.guilds` at all,
`cache: false` saves the most.

### Sharing data through Redis

Members and messages can [be kept in Redis](./remembering#redis-or-a-place-of-your-own). Servers, channels and roles stay in the memory
of each process, because `message.guild` and `guild.roles` answer right away. To share them with a website, for example, save what
it needs:

```ts
import { createClient } from "redis";

const redis = await createClient().connect();

client.on("guildAdd", (guild) => redis.hSet("servers", guild.id, guild.name));
client.on("guildRemove", ({ id }) => redis.hDel("servers", id));
client.on("ready", async () => {
  for (const guild of client.guilds.values()) await redis.hSet("servers", guild.id, guild.name);
});
```

## Less traffic

With `compress: true`, Discord sends events compressed:

```ts
const client = new Client(process.env.BOT_TOKEN, { intents: ["guilds"], compress: true });
```

This saves most of the traffic for events, but unpacking them takes more processor time than everything else Aypa does
with them. Turn it on if you pay for traffic, and leave it off otherwise.

## Measurements

These are for 1,000 servers with 30 channels, 20 roles, 30 emojis, 5 threads and 50 members each, on a normal computer with
Node.js 22. Real numbers depend on your servers and computer:

| Setting | Memory for the servers | Processor time per message | Traffic per message |
| --- | --- | --- | --- |
| Default | 41 MB | 0.05 ms | 780 bytes |
| Without emojis, stickers and threads | 33 MB | 0.05 ms | 780 bytes |
| `cache: false` | 9 MB | 0.04 ms | 780 bytes |
| All members | 73 MB | 0.05 ms | 780 bytes |
| 10 members per server | 48 MB | 0.05 ms | 780 bytes |
| `compress: true` | 41 MB | 0.13 ms | 90 bytes |

The made-up messages here are very similar, so real ones compress less. You can repeat this with `yarn bench` in
[Aypa's repository](https://github.com/Aypajs/Aypa).

## More than 150,000 servers

Discord contacts you before your bot gets that large, and tells you a number. The number of connections then has to be a
multiple of it, which `"auto"` takes care of. Discord also lets several connections log in at the same time, and Aypa makes
use of that.
