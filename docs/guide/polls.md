# Polls

```ts
const message = await client.sendMessage("CHANNEL_ID", {
  poll: {
    question: "What should we play?",
    answers: ["Chess", { text: "Football", emoji: "⚽" }],
    hours: 48,
  },
});
```

| Setting | Meaning |
| --- | --- |
| `question` | Up to 300 characters |
| `answers` | Up to 10 texts of up to 55 characters, with an `emoji` if you want one |
| `hours` | How long people can vote, up to 768, which is 32 days. Default: 24. |
| `multiple` | Let people pick more than one answer |

Polls also work in replies to commands and in [webhooks](./webhooks), but not together with a
[layout](./layouts). You cannot change a poll once it is sent.

## Results

Fetch the message to get the current votes:

```ts
const message = await client.fetchMessage("CHANNEL_ID", "MESSAGE_ID");

for (const answer of message.poll?.answers ?? []) {
  console.log(`${answer.text}: ${answer.votes}`);
}
```

`votes` is `null` when Discord leaves the results out, which can happen for messages you did not
fetch. While people can still vote, the numbers may be slightly off. They are final once `poll.ended`
is `true`.

For other people's polls you need the `messageContent` intent.

```ts
const voters = await message.fetchVoters(1); // the ID of the first answer
await message.endPoll(); // only the bot's own polls
```

## Votes as they come in

Votes need the `guildMessagePolls` intent, or `directMessagePolls` in direct messages:

```ts
client.on("pollVoteAdd", ({ userId, messageId, answerId }) => {
  console.log(`${userId} voted for answer ${answerId} of ${messageId}`);
});
```

`pollVoteRemove` tells you when someone takes back a vote.
