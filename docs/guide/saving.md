# Saving data

A bot forgets everything when it stops. `aypa/storage` keeps settings, points and the like in a file, without a database to set up.
You need Node.js 22.13 or newer.

```ts
import { storage } from "aypa/storage";

const settings = storage("settings", { welcomeChannel: "", language: "en-US" });

settings.set("SERVER_ID", { welcomeChannel: "CHANNEL_ID" });
console.log(settings.get("SERVER_ID").welcomeChannel);
```

The object has the defaults. `get()` returns them for everything that was not set, so you never have to check whether something is
there. When a new version of your bot needs one more setting, add it to the defaults.

| | |
| --- | --- |
| `get(id)` | What is saved, with the defaults for the rest |
| `set(id, changes)` | Changes what you name. `undefined` brings the default back |
| `update(id, change)` | Changes something that depends on what is there |
| `has(id)` | Whether something is saved |
| `delete(id)` | Forgets it |
| `list(options)` | Everything that is saved |
| `count(options)` | How many are saved |
| `clear()` | Forgets everything in this storage |

Nothing here needs `await`. Everything is saved when the line is done.

## Points for members

For something that belongs to a person in a server, use both IDs:

```ts
import { command } from "aypa";
import { storage } from "aypa/storage";

const points = storage("points", { points: 0 });

export default [
  command({
    name: "thank",
    description: "Give someone a point",
    guildOnly: true,
    options: { user: { type: "user", description: "Who helped you", required: true } },
    async run(interaction, { user }) {
      const now = points.update([interaction.guildId!, user.id], ({ points }) => ({ points: points + 1 }));
      await interaction.reply(`${user} now has ${now.points} points.`);
    },
  }),
  command({
    name: "top",
    description: "Who has the most points",
    guildOnly: true,
    async run(interaction) {
      const best = points.list({ within: interaction.guildId!, sortBy: "points", limit: 10 });
      const lines = best.map(({ ids: [, userId], value }) => `<@${userId}>: ${value.points}`);
      await interaction.reply({ content: lines.join("\n") || "Nobody has points yet.", allowedMentions: { users: false } });
    },
  }),
];
```

To tell someone their place, count who has more. This is much faster than reading everyone with `list()`:

```ts
import { storage } from "aypa/storage";

const points = storage("points", { points: 0 });
const own = points.get(["SERVER_ID", "USER_ID"]).points;
const place = points.count({ within: "SERVER_ID", above: { points: own } }) + 1;
```

Use `update()` for points and not `get()` with `set()`. Then no point is lost if two people thank someone at the same time, also with
[several processes](./sharding#several-processes).

::: tip Ready to use
`yarn aypa add extra levels` gives members points for writing messages, with `/rank` and `/leaderboard`.
:::

## What you can save

Texts, numbers, `true`, `false`, `null`, and lists and objects of these. Save the ID of a member or channel instead of the object, and
a date as `date.getTime()`. Aypa says so if something does not work.

A value is saved as a whole. For long lists that grow, use one entry each instead: `[guild.id, user.id, warningId]`.

## Where it is

Everything is in `data/storage.sqlite`, in the folder where you start the bot. For another place:

```ts
import { storageFile } from "aypa/storage";

storageFile("/var/lib/my-bot/storage.sqlite");
```

- **Keep `data` out of Git.** Bots from `yarn create aypa` do that. In others, add `/data` to `.gitignore`.
- **Hosts that reset the files** with every new version, such as most containers, need a volume for this folder.
- **Copy it regularly** to another computer. Stop the bot first, or use the way that is shown for [databases](./databases#backups).
- **Delete what you no longer need.** People may ask you to forget them, and when a bot leaves a server, it has no use for its settings:

```ts
import { storage } from "aypa/storage";

const settings = storage("settings", { language: "en-US" });
client.on("guildRemove", ({ id }) => settings.delete(id));
```

In [tests](./testing), everything is kept in memory, and your file stays as it is.

## When it is not enough

It is made for bots on one computer. If a website uses the same data, or you want to search in it in many ways, use a
[database](./databases).
