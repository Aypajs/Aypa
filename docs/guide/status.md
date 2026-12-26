# Bot status

```ts
client.setStatus({ type: "watching", text: "12 servers" });
```

This shows "Watching 12 servers" under the bot's name. Each call replaces the previous status.

You can set it at any time. Before `connect()`, the bot appears with it right away. Aypa also restores
it when the bot reconnects.

| Setting | Meaning |
| --- | --- |
| `text` | The text under the name. Leave it out to show none. |
| `type` | The word before the text: `"playing"`, `"watching"`, `"listening"`, `"competing"` or `"streaming"`. The default, `"custom"`, shows only your text. |
| `status` | The colored dot: `"online"`, `"idle"`, `"dnd"` (do not disturb) or `"invisible"`. Default: `"online"`. |
| `url` | A Twitch or YouTube link. Required for `"streaming"`, and only allowed there. |

```ts
client.setStatus({ status: "dnd", text: "Down for maintenance" });
```

## Keeping it up to date

```ts
const update = () =>
  client.setStatus({ type: "watching", text: `${client.guilds.size} servers` });

client.on("ready", update);
client.on("guildAdd", update);
client.on("guildRemove", update);
```

Discord limits how often a status can change. If you change it faster than that, Aypa waits a few
seconds and then sends only the latest one.
