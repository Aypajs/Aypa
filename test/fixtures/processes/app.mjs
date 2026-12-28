// The bot that test/processes*.test.js starts in several processes.
import { Client } from "../../../dist/index.js";

const { BASE, SHARDS } = process.env;
const client = new Client("tok", {
  intents: ["guilds", "guildMessages"],
  shards: SHARDS ? Number(SHARDS) : undefined,
  rest: { baseURL: BASE, retries: 0 },
});
const { processes } = client;

processes
  .answer("info", () => ({ id: processes.id, first: processes.first, count: processes.count, pid: process.pid, guilds: [...client.guilds.keys()] }))
  .answer("connections", () => client.connections)
  .answer("date", ({ date, map }) => ({ date, map, text: typeof date }))
  .answer("fails", () => {
    if (processes.id === 1) throw new Error("no luck");
  })
  .answer("function", () => () => {})
  .answer("silent", () => new Promise(() => {}))
  .answer("crash", (id) => {
    if (processes.id === id) setImmediate(() => process.exit(3));
    return new Promise(() => {});
  })
  .answer("send", (count) => Promise.all(Array.from({ length: count }, (_, i) => client.rest.get(`/users/${processes.id}${i}${"0".repeat(16)}`))).then(() => {}))
  .answer("close", (id) => {
    if (processes.id === id) setTimeout(() => client.close(), 50);
  });

if (process.env.BROKEN) throw new Error("This version is broken");
if (process.env.EARLY) await client.rest.get("/early");
if (process.env.CLEAN_UP) {
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.once(signal, async () => {
      client.close();
      await new Promise((resolve) => setTimeout(resolve, 100));
      await fetch(`${BASE}/cleaned-up/${processes.id}`);
    });
  }
}
if (process.env.CRASH_AFTER_READY) client.on("ready", () => processes.id === 1 && setTimeout(() => process.exit(4), 50));
// Ends the first process the first time, while the second one still waits to log in.
if (process.env.CRASH_WHILE_STARTING && processes.first) {
  const { url } = await client.rest.get("/first-time");
  if (url) client.on("ready", () => setTimeout(() => process.exit(5), 50));
}
if (process.env.RESTART_WHILE_STARTING && processes.first) {
  const { url } = await client.rest.get("/first-time");
  if (url) client.on("ready", () => processes.restart());
}
if (process.env.CATCH) client.on("error", () => {});

// Tests ask through a message in a channel, because they are not a process of the bot themselves.
client.on("messageCreate", async (message) => {
  const { method, args } = JSON.parse(message.content);
  let body;
  try {
    body = { value: await processes[method](...args) };
  } catch (error) {
    body = { error: error.message };
  }
  await client.rest.post("/result", { body });
});

if (process.env.CATCH) await client.connect().catch(() => {});
else await client.connect();
