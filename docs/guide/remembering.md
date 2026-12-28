# What Aypa remembers

Aypa keeps servers, channels, active threads, roles and [who is in a voice channel](./voice) in memory,
and updates them as they change. Members and messages are left out, because they need the most memory.
If your bot needs them, turn them on:

```ts
import { Client } from "aypa";

const client = new Client(process.env.BOT_TOKEN, {
  intents: ["guilds", "guildMembers", "guildPresences", "guildMessages", "messageContent"],
  cache: { members: true, messages: 100, presences: true },
});
```

| Option | What is remembered | Where you find it | Intents |
| --- | --- | --- | --- |
| `members` | Members, with their roles and nickname | `guild.members` | `guilds`, `guildMembers` |
| `messages` | This many of the last messages in each channel | `channel.messages` | `guildMessages` or `directMessages` |
| `presences` | Who is online, and what they do | `member.presence`, `guild.presences` | `guilds`, `guildPresences` |

Turn on only what you use. If an intent is missing, `new Client()` fails and names it.

## Deleted and edited messages

Discord only tells you the ID of a deleted message. With `messages`, you also see what it said:

```ts
client.on("messageDelete", ({ message }) => {
  if (message) console.log(`${message.author.tag} deleted: ${message.content}`);
});

client.on("messageUpdate", (message, old) => {
  if (old && old.content !== message.content) console.log(`"${old.content}" is now "${message.content}"`);
});
```

`message` and `old` are `undefined` for messages that were sent before the bot started, or that are older
than the number you chose. The text is empty without the `messageContent` intent. For direct messages, Aypa
remembers the 1,000 conversations that were used last.

## Members

`memberUpdate` tells you what changed, and `memberRemove` which roles someone had:

```ts
client.on("memberUpdate", (member, old) => {
  const added = member.roleIds.filter((id) => old && !old.roleIds.includes(id));
  if (added.length) console.log(`${member.displayName} got ${added.length} new roles`);
});

client.on("memberRemove", ({ user, member }) => {
  console.log(`${user.tag} left with ${member?.roleIds.length ?? "unknown"} roles`);
});
```

Discord does not send all members of a server at the start. Aypa remembers those it sees, for example
because they write something. Load the rest when you need everyone:

```ts
const guild = client.guilds.get("SERVER_ID")!;

await guild.loadMembers();
console.log(`${guild.members.size} members`);
```

See [Listing members](./moderation#listing-members) for more about that.

## Who is online

```ts
const guild = client.guilds.get("SERVER_ID")!;

console.log(`${guild.presences.size} members are online`);

client.on("presenceUpdate", (presence) => {
  const game = presence.activities.find((activity) => activity.type === "playing");
  if (game) console.log(`${presence.userId} is playing ${game.name}`);
});
```

`status` is `"online"`, `"idle"`, `"dnd"` or `"offline"`, and `devices` tells where they are online. People
who are offline are not remembered, so their `member.presence` is `null`.

::: tip
These events come very often in large servers, and once for every server someone shares with your bot.
`guildPresences` is a privileged intent, so turn it on in the
[developer portal](https://discord.com/developers/applications) first.
:::

## Less memory

These options are for [large bots](./sharding), and for hosts with little memory:

```ts
const client = new Client(process.env.BOT_TOKEN, {
  intents: ["guilds", "guildMembers"],
  cache: {
    members: { limit: 200, filter: (member) => !member.user.bot },
    leaveOut: ["emojis", "stickers", "threads"],
  },
});
```

- **`members.limit`** is how many members to remember in each server. Those that did nothing for the longest time are
  forgotten first. The order changes all the time, so copy the list before a loop that waits:
  `[...guild.members.values()]`.
- **`members.filter`** decides who is worth remembering. The bot itself always is.
- **`leaveOut`** is for what your bot does not use. `guild.emojis` and `guild.stickers` are then empty, and threads are not in
  `client.channels` and `guild.channels`, so `message.channel` is `null` in them.

Everything still arrives in events, and you can still ask Discord with `guild.fetchMember()`, `guild.fetchEmojis()` or
`client.fetchChannel()`. `guild.loadMembers()` returns everyone, however many are remembered.

## Remembering nothing

```ts
const client = new Client(process.env.BOT_TOKEN, { intents: ["guilds"], cache: false });

const guild = await client.fetchGuild("SERVER_ID");
const channel = await client.fetchChannel("CHANNEL_ID");
```

`client.guilds` and `client.channels` are then empty, and `guild` and `channel` are `null` on
messages and interactions.
