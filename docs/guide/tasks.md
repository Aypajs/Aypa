# Tasks and reminders

Let the bot do something by itself: every morning, every ten minutes, or once at a certain time.

## Again and again

```ts
client.task({
  name: "daily-question",
  every: "day",
  at: "09:00",
  timeZone: "Europe/Berlin",
  run: (client) => client.sendMessage("CHANNEL_ID", "Good morning! What are you up to today?"),
});
```

| `every` | Runs | Also takes |
| --- | --- | --- |
| `"minute"` | At every full minute | |
| `"hour"` | At every full hour | `at: ":30"` for half past |
| `"day"` | At midnight | `at: "09:00"` |
| `"week"` | On Monday at midnight | `at`, and `on: "friday"` or `on: ["monday", "friday"]` |
| `"month"` | On the first at midnight | `at`, and `on: 15`. In shorter months, `31` is the last day |
| `{ minutes: 10 }` | Every ten minutes after the start. Also `seconds`, `hours` and `days` | |

Without a `timeZone`, the time is that of the computer. Servers often use UTC, so better set it. When clocks are changed in
spring and autumn, a daily task still runs exactly once a day.

Tasks start when the bot is ready. An error goes to the [`error` event](./errors), and the task runs again the next time.

- **If it takes too long:** a task never runs twice at once. The next time is left out if it is still busy.
- **If the bot is off:** that time is left out too. For something that must happen, use [`later()`](#once).
- **In [several processes](./sharding#several-processes):** tasks only run in the first one, which only knows its own part of the servers.

`client.tasks` lists the tasks with the `next` time, and `client.runTask("daily-question")` runs one now.

## In files

In a bot from `yarn create aypa`, `yarn aypa add task` makes a file:

```ts
// src/tasks/DailyQuestionTask.ts
import { task } from "aypa";

export default task({
  name: "daily-question",
  every: "day",
  at: "09:00",
  run: (client) => client.sendMessage("CHANNEL_ID", "Good morning!"),
});
```

The first time, it also makes `src/bot.ts` load the folder. In another project, add it to [`client.load()`](./folders) yourself.

Unlike with `setInterval()`, a task that you change is swapped when you [reload](./reloading), and never runs twice.

## Once

`later()` does something once, such as a reminder. What is waiting is [saved](./saving), so it also happens after a restart:

```ts
// src/commands/general/RemindCommand.ts
import { type Client, command } from "aypa";
import { later } from "aypa/storage";

const reminder = later({
  name: "reminder",
  run: (client: Client, { channelId, text }: { channelId: string; text: string }) => client.sendMessage(channelId, text),
});

export default [
  reminder,
  command({
    name: "remind",
    description: "Remind you of something",
    options: {
      minutes: { type: "integer", description: "In how many minutes", min: 1, required: true },
      text: { type: "string", description: "What to say", required: true },
    },
    async run(interaction, { minutes, text }) {
      reminder.in({ minutes }, { channelId: interaction.channelId!, text });
      await interaction.reply({ content: "I will remind you.", ephemeral: true });
    },
  }),
];
```

Export the task too, as above, so that the bot knows it after a restart. Without folders, use `reminder(client)`.

| | |
| --- | --- |
| `reminder.in({ hours: 1 }, data)` | After a while |
| `reminder.at(date, data)` | At a time |
| `reminder.list()` | Everything that waits, with `id`, `due` and `data` |
| `reminder.cancel(id)` | Takes one back |

If the bot is off when the time comes, it runs right after the next start. `data` can be texts, numbers and objects of these, so
save IDs instead of Discord's objects. Keep the `name`, or what already waits is not found anymore.

If the bot stops in the middle of one, that one starts again after the restart, so it can happen twice. An error does not start it again.

::: tip Ready to use
`yarn aypa add extra reminders` adds `/remind` and `/reminders` to your bot.
:::

## Test them

In [tests](./testing#time), nothing runs by itself. `await bot.task("daily-question")` runs a task now. For a task from
`later()`, it runs everything that waits.
