# Databases

For most bots, [`aypa/storage`](./saving) is all you need to keep points and settings. Use a database of your own when a website needs
the same data, or when you want to search in it in many ways.

| | Good for |
| --- | --- |
| **SQLite** | A bot on one computer. One file, nothing to install, part of Node.js |
| **PostgreSQL** | Several bots or a website that use the same data |

Do not write JSON files yourself. If the bot stops while it writes, the file is broken.

## SQLite

You need Node.js 22.13 or newer. Older versions of 22 need `--experimental-sqlite`, and some versions show a warning
that you can ignore.

Keep everything about the database in one file:

```ts
// src/utils/database.ts
import { DatabaseSync } from "node:sqlite";

const database = new DatabaseSync(process.env.DATABASE ?? "bot.db");

database.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS points (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    points INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, user_id)
  );
`);

const add = database.prepare(`
  INSERT INTO points (guild_id, user_id, points) VALUES (?, ?, ?)
  ON CONFLICT DO UPDATE SET points = points + excluded.points
  RETURNING points
`);
const top = database.prepare("SELECT user_id, points FROM points WHERE guild_id = ? ORDER BY points DESC LIMIT 10");

export function addPoints(guildId: string, userId: string, points: number): number {
  return Number(add.get(guildId, userId, points)?.points);
}

export function topPoints(guildId: string): { userId: string; points: number }[] {
  return top.all(guildId).map((row) => ({ userId: String(row.user_id), points: Number(row.points) }));
}
```

Then use it in a command:

```ts
// src/commands/general/PointsCommand.ts
import { command } from "aypa";
import { addPoints, topPoints } from "../../utils/database.js";

export default [
  command({
    name: "thank",
    description: "Give someone a point",
    guildOnly: true,
    options: { member: { type: "member", description: "Who helped you", required: true } },
    async run(interaction, { member }) {
      if (!member) return interaction.reply("They are not in this server anymore.");
      const points = addPoints(interaction.guildId!, member.id, 1);
      await interaction.reply(`${member} now has ${points} points.`);
    },
  }),
  command({
    name: "top",
    description: "Who has the most points",
    guildOnly: true,
    async run(interaction) {
      const lines = topPoints(interaction.guildId!).map(({ userId, points }) => `<@${userId}>: ${points}`);
      await interaction.reply({ content: lines.join("\n") || "Nobody has points yet.", allowedMentions: { users: false } });
    },
  }),
];
```

Add `*.db*` to your `.gitignore`, so that the data stays out of Git.

::: warning
Save IDs as `TEXT`. They are too large for JavaScript numbers, which would change the last digits.
:::

::: danger
Always use `?` for values, as above. Never put what people type into the SQL text, or they can read and delete your data.
:::

## PostgreSQL

Install a package for it, such as [`postgres`](https://www.npmjs.com/package/postgres), and put the address in `.env` as
`DATABASE_URL`:

```ts
import postgres from "postgres";

const sql = postgres(process.env.DATABASE_URL!);

export async function addPoints(guildId: string, userId: string, points: number): Promise<number> {
  const [row] = await sql`
    INSERT INTO points (guild_id, user_id, points) VALUES (${guildId}, ${userId}, ${points})
    ON CONFLICT (guild_id, user_id) DO UPDATE SET points = points.points + excluded.points
    RETURNING points
  `;
  return row.points;
}
```

This looks as if the values become part of the SQL, but the package sends them separately, so it is safe.

A database on another computer takes time. If a command needs more than 3 seconds, call `interaction.defer()` first.

## In tests

Set `DATABASE=:memory:` to start every [test](./testing) with an empty SQLite database that leaves no file behind:

```sh
DATABASE=:memory: yarn test
```

On Windows, use `$env:DATABASE = ":memory:"` in PowerShell first.

## Backups

Copy the database regularly, to another computer. For SQLite, do not copy the file while the bot writes to it. This makes
a safe copy at any time:

```ts
import { DatabaseSync } from "node:sqlite";

const database = new DatabaseSync("bot.db");
database.prepare("VACUUM INTO ?").run(`backup-${Date.now()}.db`);
```

This works for `data/storage.sqlite` of [`aypa/storage`](./saving) too.
