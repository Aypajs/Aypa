# Hosting

Your bot is online as long as its program runs. For a bot that is always online, run it on a computer that never sleeps.

| | |
| --- | --- |
| **A small server (VPS)** | Works for every bot. 1 GB of memory is plenty for most |
| **A computer at home** | Fine too, for example a Raspberry Pi. The bot needs no open port |
| **A platform for containers** | Give it the [Dockerfile](#docker) below. The plan must not put the bot to sleep |
| **Serverless** | Only for bots in [web mode](./web), which get no events |

Run the bot only once. Two copies with the same token both answer everything.

## On a Linux server

Install [Node.js](https://nodejs.org/en/download), copy your project there and install its packages. Create `.env` on the
server by hand. Then make the file `/etc/systemd/system/my-bot.service`:

```ini
[Unit]
Description=My Discord bot
Wants=network-online.target
After=network-online.target

[Service]
User=bot
WorkingDirectory=/home/bot/my-bot
ExecStart=/usr/bin/node --env-file=.env src/bot.js
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
```

Use the path that `which node` shows, a user that is not `root`, and `src/bot.ts` for TypeScript. Then start it:

```sh
sudo systemctl enable --now my-bot
```

It now starts with the server, and again after a crash. These commands help you later:

```sh
sudo systemctl restart my-bot   # after an update
journalctl -u my-bot -f         # what the bot prints
```

## Docker

Put this `Dockerfile` in your project:

```dockerfile
FROM node:24-slim
WORKDIR /bot
COPY package.json yarn.lock ./
RUN yarn install --frozen-lockfile --production
COPY src ./src
# For files that have to stay, such as a database.
RUN mkdir /data && chown node /data
ENV DATABASE=/data/bot.db
USER node
CMD ["node", "src/bot.js"]
```

With npm, copy `package-lock.json` and run `npm ci --omit=dev` instead. Use `src/bot.ts` for TypeScript. The
music extra also needs `RUN apt-get update && apt-get install -y ffmpeg`.

```sh
docker build -t my-bot .
docker run -d --name my-bot --init --restart unless-stopped --env-file .env -v my-bot-data:/data my-bot
```

`docker logs -f my-bot` shows what the bot prints. A container loses its files when you replace it, except those in
`/data`. The [SQLite example](./databases) puts its database there.

## Keep the token safe

- Keep it in `.env`, and `.env` in `.gitignore`. The starter does that. For Docker, add `.env` to `.dockerignore` too.
- On a platform, use its page for secrets or environment variables.
- Never send it to anyone, and never print it.

If it got out, press **Reset Token** in the [developer portal](https://discord.com/developers/applications) right away. The old
token stops working. Deleting it from Git is not enough, because the history keeps it.

## Restarts and updates

To bring in changed commands without a restart, see [Reloading](./reloading#while-the-bot-runs).

Aypa reconnects by itself when the connection breaks. Let the program restart for everything else, as above. Close the
bot when it is told to stop, so that it goes offline right away:

```ts
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => client.close());
}
```

If something else keeps your program running, such as a database, close that too.

Buttons with [`client.component()`](./components) still work after a restart. Those with `waitForClick()` do not, because the
bot no longer remembers the question.

## See what happens

Always listen for errors. Otherwise, one that nobody handles ends your bot:

```ts
client.on("error", (error) => console.error(error));
client.on("disconnect", ({ reason }) => console.warn("Disconnected:", reason));
```

`client.latency` tells how long Discord takes to answer, in milliseconds. When your bot gets large, see
[Large bots](./sharding).
