# Reloading

Change a command while the bot stays online, instead of starting it again.

## While you work

In a bot from `yarn create aypa`, run:

```sh
yarn dev
```

When you save a file, Aypa swaps it and everything that uses it. A command that looks different on Discord now is synced again.
If the file has a mistake, you see the error, and the bot goes on with what it had before.

Some files only run once, such as `src/bot.js` and `src/client/client.js`. When you change one of these, `.env`, or something that
they use, the bot restarts.

In another project, use `aypa dev` with the file of your bot. This works for files that the bot loads with
[`client.load()`](./folders):

```json
{
  "scripts": {
    "dev": "aypa dev src/bot.js"
  }
}
```

::: tip Older versions of Node.js
Swapping files needs Node.js 22.15 or newer. With an older one, `aypa dev` restarts the bot after every change.
:::

## While the bot runs

`client.reload()` does the same for a bot that is already in use. Start it with `--import aypa/reload`:

```sh
node --import aypa/reload --env-file=.env src/bot.js
```

Then add a command for yourself:

```ts
import { command } from "aypa";

export default command({
  name: "reload",
  description: "Load changed files again",
  ownerOnly: true,
  async run(interaction) {
    await interaction.defer({ ephemeral: true });
    try {
      const { files, restart, syncError } = await interaction.client.reload();
      const later = restart.length ? ` ${restart.length} more need a restart.` : "";
      const problem = syncError ? ` Discord did not take the commands: ${syncError.message}` : "";
      await interaction.editReply(`${files.length} files were loaded again.${later}${problem}`);
    } catch (error) {
      await interaction.editReply(`Nothing has changed: ${error instanceof Error ? error.message : error}`);
    }
  },
});
```

Either all changed files work, or none of them is used. `restart` has the changed files that only a restart can
bring in. If the new commands could not be synced, the files are in use anyway, `syncError` says why, and the next reload tries again.

A bot in [several processes](./sharding#several-processes) does not need this. `client.processes.restart()` restarts them one
after another. `client.reload()` would only change the process it is used in.

## Good to know

- Variables in a file start again from the beginning, such as the queue of a music command. Keep what should stay in a file that
  you rarely change, or in a [database](./databases).
- Timers from `setInterval()` in a reloaded file keep running next to the new ones. Start them in the file of your client instead.
- `ready` was already emitted, so a changed `ready` event runs at the next start.
- [Plugins](./plugins) cannot be added twice, so use them in the file of your client.
- CommonJS files need a restart.
- Node.js does not forget the old version of a file. A reload costs a few kilobytes, so restart the bot from time to time if you
  reload it all day.
