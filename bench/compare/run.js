// Measures one bot in a fresh process, so that the packages do not influence each other.
import { fork } from "node:child_process";
import { once } from "node:events";
import { performance } from "node:perf_hooks";
import { setTimeout as sleep } from "node:timers/promises";
import { bots } from "./bots.js";

const { name, world } = JSON.parse(process.argv[2]);
const REQUESTS = 90;

const memory = async () => {
  // The last sockets and buffers go a little later.
  for (let i = 0; i < 4; i++) {
    globalThis.gc();
    await sleep(60);
  }
  const { heapUsed, external } = process.memoryUsage();
  return (heapUsed + external) / 1024 ** 2;
};
const middle = (numbers) => numbers.sort((a, b) => a - b)[numbers.length >> 1];
const cpuSince = (start) => {
  const { user, system } = process.cpuUsage(start);
  return (user + system) / 1000;
};

let time = performance.now();
const library = await bots[name].load();
const load = performance.now() - time;
const before = await memory();

const discord = fork(new URL("../discord.js", import.meta.url), [JSON.stringify(world)], { execArgv: [] });
const [{ url, channels }] = await once(discord, "message");

let received = 0;
let length = 0;
let finish = () => {};
const bot = await bots[name].create(library, url, (content, author) => {
  // Reads what bots usually read, because some packages only prepare it then.
  length += content.length + author.length;
  if (++received === world.events) finish();
});

time = performance.now();
await bot.start();
while ((await bot.servers()) < world.guilds) await sleep(2);
const start = performance.now() - time;
const started = (await memory()) - before;

const done = new Promise((resolve) => (finish = resolve));
let cpu = process.cpuUsage();
time = performance.now();
discord.send("events");
await done;
const rate = world.events / ((performance.now() - time) / 1000);
const event = cpuSince(cpu) / world.events;
const after = (await memory()) - before;

// The first requests open the connections, and one second is Discord's limit for 50 requests.
for (const channel of channels.slice(0, 20)) await bot.send(channel);
await sleep(1100);
const times = [];
let requests = 0;
for (let i = 0; i < REQUESTS; i++) {
  cpu = process.cpuUsage();
  time = performance.now();
  await bot.send(channels[20 + (i % 40)]);
  times.push(performance.now() - time);
  requests += cpuSince(cpu);
  if (i % 45 === 44) await sleep(1100);
}

process.send({ load, start, started, after, rate, event, request: middle(times), requestCpu: requests / REQUESTS }, () => {
  discord.kill();
  process.exit();
});
