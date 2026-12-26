# Errors and rate limits

Every error Aypa throws extends `AypaError`.

```ts
import { DiscordAPIError, RateLimitError } from "aypa";

try {
  await client.sendMessage("CHANNEL_ID", "Hello!");
} catch (error) {
  if (error instanceof DiscordAPIError) {
    console.error(error.status, error.code, error.message);
  } else if (error instanceof RateLimitError) {
    console.error(`Try again in ${error.retryAfter} ms`);
  } else {
    throw error;
  }
}
```

| Error | Meaning |
| --- | --- |
| `DiscordAPIError` | Discord refused a request. The message names the fields that were wrong. |
| `RateLimitError` | The wait would be longer than `rest.maxWait` |
| `GatewayError` | The connection failed in a way that reconnecting cannot fix, such as a wrong token |

## Errors in your handlers

Anything thrown in an event, command, button or form handler goes to the `error` event, so one bug
does not break the connection.

```ts
client.on("error", (error) => console.error(error));
```

## Rate limits

Aypa follows Discord's limits for you. Requests that have to wait are queued, and unrelated requests
keep running. When the wait would be longer than a minute, the request fails with a `RateLimitError`
instead. Change that with `rest.maxWait`:

```ts
const client = new Client(process.env.BOT_TOKEN, {
  intents: ["guilds"],
  rest: { maxWait: 10_000 },
});
```

## Retries

After a network or server error, requests are tried up to three more times. `POST` requests are never
repeated, so a message is not sent twice.
