// "yarn bench" measures how fast Aypa is and how much memory it needs, with an imitation of Discord on this computer.
import { fork } from "node:child_process";
import { once } from "node:events";

const RUNS = 3;
const world = { guilds: 1000, channels: 30, roles: 20, emojis: 30, threads: 5, members: 50, events: 30_000 };
const settings = {
  "Default": {},
  "Without emojis and threads": { cache: { leaveOut: ["emojis", "stickers", "threads"] } },
  "Remembering nothing": { cache: false },
  "All members": { cache: { members: true } },
  "10 members per server": { cache: { members: { limit: 10 } } },
  "Compressed": { compress: true },
};

console.log(`Node.js ${process.version}, ${world.guilds} servers with ${world.channels} channels, ${world.roles} roles, ${world.emojis} emojis, ${world.threads} threads and ${world.members} members each`);
console.log(`The middle of ${RUNS} runs with ${world.events} messages\n`);

const results = Object.fromEntries(Object.keys(settings).map((name) => [name, []]));
// Each round has every setting once, so that a slow moment does not hit only one of them.
for (let run = 0; run < RUNS; run++) {
  for (const [name, options] of Object.entries(settings)) {
    const child = fork(new URL("run.js", import.meta.url), [JSON.stringify({ world, options })], { execArgv: ["--expose-gc"] });
    const [result] = await Promise.race([
      once(child, "message"),
      once(child, "exit").then(([code]) => Promise.reject(new Error(`"${name}" ended with code ${code}`))),
    ]);
    results[name].push(result);
    if (child.exitCode === null) await once(child, "exit");
  }
}

const middle = (name, key) => results[name].map((result) => result[key]).sort((a, b) => a - b)[Math.floor(RUNS / 2)];
console.table(
  Object.fromEntries(
    Object.keys(settings).map((name) => [
      name,
      {
        "Events per second": Math.round(middle(name, "rate")),
        "CPU per event (µs)": Math.round(middle(name, "cpu")),
        "Bytes per event": Math.round(middle(name, "bytes")),
        "Memory (MB)": Math.round(middle(name, "memory")),
        "Start (ms)": Math.round(middle(name, "start")),
      },
    ]),
  ),
);
console.log(`Loading the package takes ${Math.round(middle("Default", "load"))} ms.`);
