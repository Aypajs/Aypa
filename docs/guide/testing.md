# Testing

`aypa/testing` runs your bot in an imitation of Discord. Your tests need no token, no server and no internet, and take a
few milliseconds. It works with every test tool. The examples use the one that is part of Node.js.

A bot from `yarn create aypa` already has a test. Run it with `yarn test`.

```ts
// test/bot.test.ts
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { testBot } from "aypa/testing";
import client from "../src/client/client.js";

await client.load(new URL("../src/commands", import.meta.url), new URL("../src/events", import.meta.url));
const bot = await testBot(client);
after(() => bot.close());

test("/ping answers", async () => {
  const reply = await bot.command("ping");
  assert.equal(reply.content, "Pong!");
});
```

::: warning
Import `aypa/testing` above the file with your client. From then on, no client in this test sends anything to
Discord, even if a real token is set.
:::

`testBot()` connects the bot to a server with one channel. If your file calls `client.connect()` itself, that works too.

## Commands

```ts
import { testBot } from "aypa/testing";

const bot = await testBot(client);

const reply = await bot.command("ban", {
  by: bot.owner,
  options: { member: bot.tester, reason: "spam" },
});

console.log(reply.content, reply.ephemeral, reply.embeds);
```

Everything is ready when the promise resolves: the bot has answered, or is waiting for something such as a click.

| | |
| --- | --- |
| `by` | Who uses it. Default: `bot.tester`, a member without special permissions |
| `options` | What they fill in. Members, roles, channels and files (`{ name, data }`) work too |
| `channel`, `direct` | Where: in another channel, or in direct messages with `direct: true` |
| `target` | The member or message, for commands in the right-click menu |

A test fails if Discord would not accept the command: when a required option is missing, a number is too high, or
the person cannot see the command because of `defaultMemberPermissions` or `guildOnly`. Write subcommands with a space:
`bot.command("tag add")`.

`bot.autocomplete("search", "word", "ap")` returns what your bot suggests.

## Buttons, menus and forms

Name a button by its ID or its text, and a menu by its ID or placeholder:

```ts
import { testBot } from "aypa/testing";

const bot = await testBot(client);

const question = await bot.command("delete");
await bot.click("Yes");
console.log(question.content);

await bot.select("color", ["red", "blue"]);

const opened = await bot.command("feedback");
const thanks = await bot.submit(opened, { message: "I like it", rating: "5" });
console.log(thanks.content);
```

`question` always shows how the message looks now, so you see what the click changed. The same person clicks, unless you
set `by`. With `on: reply`, you choose the message if several have such a button.

## Messages and other events

```ts
import { testBot } from "aypa/testing";

const bot = await testBot(client);

const anna = await bot.join({ name: "anna" });
await bot.message("hello", { by: anna });
await bot.leave(anna);

console.log(bot.messages.map((message) => message.content));
```

`bot.messages` has everything the bot sent. These functions fail if your bot has not turned on the intent for the event, and
the text is empty without `messageContent`, as on Discord. A message can also be a [typed command](./typed-commands):
`await bot.message("!roll 6")`.

`bot.react(message, "👍")` adds a reaction, also `by` someone else.

`bot.event("CHANNEL_PINS_UPDATE", { … })` sends any other event, with the data as in
[Discord's documentation](https://docs.discord.com/developers/events/gateway-events).

## People, roles and channels

```ts
import { testBot } from "aypa/testing";

const bot = await testBot(client);

const helpers = bot.addRole({ name: "Helpers", permissions: ["ManageMessages"] });
const ben = bot.addMember({ name: "ben", roles: [helpers] });
const logs = bot.addChannel({ name: "logs", id: "123456789012345678" });

await bot.command("clear", { by: ben, channel: logs, options: { count: 5 } });
console.log(bot.member(ben.id).roleIds);
```

They appear without an event. Give an `id` if your bot looks for a certain one. `bot.member(id)` shows someone as they
are now, and `bot.hasMember(id)` tells whether they are still in the server.

## Webhooks and Activities

```ts
import { testBot } from "aypa/testing";

const bot = await testBot(client);

const { url } = bot.addWebhook({ name: "Log" });

const reply = await bot.command("play");
console.log(await client.fetchActivity(reply.activityId!));
bot.endActivity(reply.activityId!);
```

Give `url` to your bot if it uses `new Webhook(url)`. `reply.activityId` is the Activity that a command opened, and
`bot.addActivity({ members: [bot.tester] })` starts one without a command. `bot.messages` has the messages of webhooks too.

As on Discord, pinning a message or starting a thread without one adds a notice to the channel. You see it with `channel.fetchMessages()`, but not in `bot.messages`.

## What the bot asked Discord to do

```ts
import { testBot } from "aypa/testing";

const bot = await testBot(client);

const [ban] = bot.requestsTo("PUT", "/guilds/*/bans/*");
console.log(ban?.reason);
```

`bot.payloads` has what the bot sent with [`guild.shard.send()`](./sharding#sending-something-over-a-connection).

`*` stands for any ID. `bot.clear()` forgets the messages and requests so far, for example before each test.

The imitation knows messages, channels, threads, roles, members, bans, webhooks, invites and Activities. For anything else, the test fails and names the
request. Say what Discord should answer:

```ts
import { testBot } from "aypa/testing";

const bot = await testBot(client);

bot.answer("GET", "/guilds/*/preview", { id: "1", name: "My server", approximate_member_count: 30 });
```

## When something goes wrong

An error in one of your handlers makes the test fail with that error. A [`UserError`](./errors) does not, because it is an
answer for the person.

Let a request fail to see what your bot does then:

```ts
import { testBot } from "aypa/testing";

const bot = await testBot(client);

bot.refuse("PUT", "/guilds/*/bans/*");
bot.refuse("POST", "/users/@me/channels", { code: 50007, message: "Cannot send messages to this user" });
```

### What Discord refuses

The imitation refuses what Discord refuses, with the same error codes:

- Messages, embeds, buttons, menus, forms, polls and commands that are too long, empty, or have too many parts.
- Two buttons with the same ID, or a menu next to a button.
- Names of commands and options that do not fit, and required options after others.
- Changing messages of others, or answering a deleted one.
- Events in the past, and a date that is moved before the one in front of it.

By default, the bot is an administrator. Give it only the permissions that it has on your server to find what is missing:

```ts
import { testBot } from "aypa/testing";

const bot = await testBot(client, { botPermissions: ["ViewChannel", "SendMessages", "ManageRoles"] });
```

The settings of channels and the order of roles count too. So a bot without `BanMembers` cannot ban, and nobody can change a member
whose role is above their own. The error says what is missing.

## Time

Replace the timers to skip a wait, and call `bot.settle()` so that the bot can go on:

```ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { testBot } from "aypa/testing";

test("nobody answers", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const bot = await testBot(client);

  const question = await bot.command("delete");
  t.mock.timers.tick(60_000);
  await bot.settle();
  assert.equal(question.buttons.length, 0);
});
```

[Tasks](./tasks) never run by themselves in a test. `await bot.task("daily-question")` runs one.

A test fails if a handler takes longer than 5 seconds. Change that with `testBot(client, { timeout: 20 })`.

## Saved data

Everything from [`aypa/storage`](./saving) is kept in memory during a test, so your real file stays as it is. Tests in one file share it:
use `clear()` to start again.

## What tests cannot check

- **The permissions of your real server.** The imitation only knows those in `botPermissions`.
- **Every rule of Discord.** Some are not documented, and new ones come without notice.
- **Events after the bot's own actions.** For example, `memberRemove` does not follow a kick. Use `bot.leave()`.
- **Speed.** Discord waits 3 seconds for an answer, but a test waits longer. Use `defer()` for everything that takes time.
- **Rate limits, connections and voice.** A bot cannot join voice channels in a test.

So try new things once on a real server too.
