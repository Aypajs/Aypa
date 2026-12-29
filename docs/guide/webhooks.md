# Webhooks

A webhook posts messages in one channel, under any name and avatar. It needs no bot and no
connection, which makes it a good fit for scripts and notifications.

```ts
import { Webhook } from "aypa";

const webhook = new Webhook(process.env.WEBHOOK_URL);

await webhook.send("The backup is done");
await webhook.send({
  username: "Releases",
  avatarURL: "https://example.com/rocket.png",
  content: "Version 2 is out!",
});
```

To get a URL, open a channel's settings in Discord, then **Integrations** and **Webhooks**.

::: danger Keep the URL secret
Everyone who has it can post in your channel. Do not put it in your code or commit it.
:::

`send()` takes everything a normal [message](./messages) does except `replyTo`, including files and
[layouts](./layouts). It never pings `@everyone` unless you allow it.

## Changing messages

```ts
import { Webhook } from "aypa";

const webhook = new Webhook(process.env.WEBHOOK_URL);

const message = await webhook.send("Deploying…");
await message.edit("Deployed!");
await message.delete();
```

Store `message.id` to do this later with `webhook.editMessage(id, message)` and
`webhook.deleteMessage(id)`. A webhook can only change its own messages.

## Threads and forums

| Setting | Effect |
| --- | --- |
| `threadId` | Posts in a thread of the webhook's channel |
| `threadName` | Forum channels: starts a new post with this title |
| `tagIds` | Forum channels: the tags of the new post |

## Managing webhooks with a bot

The bot needs the `ManageWebhooks` permission.

```ts
const channel = await client.fetchChannel("CHANNEL_ID");

const webhook = await channel.createWebhook({ name: "News" });
await webhook.send("Hello!");
await webhook.edit({ name: "Announcements" });
await webhook.delete();
```

`channel.fetchWebhooks()` and `guild.fetchWebhooks()` list the ones that exist, and
`client.fetchWebhook("WEBHOOK_ID")` gets one. Webhooks of other
apps are listed too, but the bot cannot post with them, and their `url` is `null`.

::: tip Buttons
Buttons with an `id` only work on webhooks your bot has created. Other webhooks can only have link
buttons.
:::
