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
| `UserError` | A message for the person who used a command. You [throw it yourself](./command-rules#telling-people-what-went-wrong). |
| `CooldownError` | A `UserError` for a command on [cooldown](./command-rules#cooldowns). `retryAfter` is in milliseconds. |
| `GatewayError` | The connection failed in a way that reconnecting cannot fix, such as a wrong token |

## Errors in your handlers

Anything thrown in an event, command, button or form handler goes to the `error` event, so one bug
does not break the connection.

```ts
client.on("error", (error) => console.error(error));
```

If a command, button, menu or form was not answered yet, the person also gets a private reply:
"Something went wrong. Please try again later." The error itself is never shown to them.

Write your own reply with `errorReply`. It gets every error, also those meant for the person, such as
cooldowns. Return a message, or `null` to show nothing:

```ts
import { Client, CooldownError, UserError } from "aypa";

const client = new Client(process.env.BOT_TOKEN, {
  intents: ["guilds"],
  errorReply(error, interaction) {
    if (error instanceof CooldownError) return `Wait ${Math.ceil(error.retryAfter / 1000)} seconds.`;
    if (error instanceof UserError) return error.message;
    return interaction.locale === "de" ? "Etwas ist schiefgelaufen." : "Something went wrong.";
  },
});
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
