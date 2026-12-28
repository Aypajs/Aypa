// Measures one setting in a fresh process, so that settings do not influence each other.
import { fork } from "node:child_process";
import { once } from "node:events";
import { performance } from "node:perf_hooks";
import { setTimeout as sleep } from "node:timers/promises";

const { world, options } = JSON.parse(process.argv[2]);
const loading = performance.now();
const { Client } = await import("../dist/index.js");
const load = performance.now() - loading;

const discord = fork(new URL("discord.js", import.meta.url), [JSON.stringify(world)], { execArgv: [] });
const [{ url }] = await once(discord, "message");
const memory = async () => {
  // The last sockets and buffers go a little later.
  for (let i = 0; i < 3; i++) {
    globalThis.gc();
    await sleep(50);
  }
  const { heapUsed, external } = process.memoryUsage();
  return (heapUsed + external) / 1024 ** 2;
};

const before = await memory();
const client = new Client("token", { intents: ["guilds", "guildMembers", "guildMessages", "guildExpressions", "messageContent"], rest: { baseURL: url }, ...options });
const starting = performance.now();
await client.connect();
const start = performance.now() - starting;
const used = (await memory()) - before;

let received = 0;
let length = 0;
const done = new Promise((resolve) => {
  client.on("messageCreate", (message) => {
    length += message.content.length;
    if (++received === world.events) resolve();
  });
});
const sent = once(discord, "message");
const cpu = process.cpuUsage();
const time = performance.now();
discord.send("events");
await done;
const seconds = (performance.now() - time) / 1000;
const { user, system } = process.cpuUsage(cpu);
const [{ bytes }] = await sent;

process.send({ load, start, memory: used, rate: received / seconds, cpu: (user + system) / received, bytes: bytes / received });
client.close();
discord.kill();
process.disconnect();
