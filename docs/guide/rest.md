# Any Discord endpoint

`client.rest` can call the whole [Discord API](https://docs.discord.com/developers/reference), with
rate limits handled:

```ts
await client.rest.patch("/channels/CHANNEL_ID", {
  body: { topic: "Welcome!" },
  reason: "Shown in the audit log",
});
```

There is a method for each kind of request: `get`, `post`, `put`, `patch` and `delete`. Add a type to
describe the result:

```ts
type Channel = { name: string };
const channel = await client.rest.get<Channel>("/channels/CHANNEL_ID");
```

| Option | Meaning |
| --- | --- |
| `body` | Sent as JSON |
| `query` | URL parameters |
| `files` | Files to upload |
| `reason` | Shown in the server's audit log |

It works without connecting, which is handy for scripts.
