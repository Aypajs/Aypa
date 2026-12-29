// "yarn bench:compare" measures Aypa and other packages in the same way, with an imitation of Discord on this computer.
// Numbers from different computers cannot be compared, only those from the same run.
import { fork } from "node:child_process";
import { appendFileSync, existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { cpus, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { bots } from "./bots.js";

const small = process.argv.includes("--small");
const rounds = small ? 1 : Number(process.env.ROUNDS ?? 5);
const world = small
  ? { guilds: 60, channels: 5, roles: 5, emojis: 5, threads: 1, members: 5, events: 500 }
  : { guilds: 400, channels: 30, roles: 20, emojis: 30, threads: 5, members: 30, events: 20_000 };
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const only = process.env.ONLY?.split("|");
const names = Object.keys(bots).filter((name) => !only || only.includes(name));

/** The files of a package and of everything it needs. */
function installed(name) {
  const folders = new Set();
  const visit = (folder) => {
    if (folders.has(folder)) return;
    folders.add(folder);
    const { dependencies = {} } = JSON.parse(readFileSync(join(folder, "package.json"), "utf8"));
    for (const dependency of Object.keys(dependencies)) {
      for (let from = folder; from !== dirname(from); from = dirname(from)) {
        const found = join(from, "node_modules", dependency);
        if (!existsSync(join(found, "package.json"))) continue;
        visit(found);
        break;
      }
    }
  };
  const size = (path, skip = "") => {
    const stats = statSync(path);
    if (!stats.isDirectory()) return stats.size;
    return readdirSync(path).reduce((sum, file) => (file === "node_modules" || file === skip ? sum : sum + size(join(path, file))), 0);
  };
  if (name === "aypa") return { packages: 1, size: (size(join(root, "dist")) + size(join(root, "README.md")) + size(join(root, "package.json"))) / 1e6 };
  visit(join(here, "node_modules", name));
  return { packages: folders.size, size: [...folders].reduce((sum, folder) => sum + size(folder), 0) / 1e6 };
}

const results = Object.fromEntries(names.map((name) => [name, []]));
for (let round = 0; round < rounds; round++) {
  // Each round has every bot once, and every second one backwards, so that a slow moment does not hit only one of them.
  for (const name of round % 2 ? names.toReversed() : names) {
    const child = fork(join(here, "run.js"), [JSON.stringify({ name, world })], { execArgv: ["--expose-gc", "--no-warnings"], stdio: ["ignore", "ignore", "inherit", "ipc"] });
    const result = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => child.kill(), 120_000);
      child.on("message", resolve);
      child.on("exit", (code) => {
        clearTimeout(timer);
        reject(new Error(`"${name}" ended with code ${code}`));
      });
    });
    results[name].push(result);
    if (child.exitCode === null) await new Promise((resolve) => child.once("exit", resolve));
    for (const end of ["", "-wal", "-shm"]) rmSync(join(tmpdir(), `aypa-bench-${child.pid}.sqlite${end}`), { force: true });
  }
}

const columns = [
  ["Loading the package", "ms", "load", 0],
  ["Start", "ms", "start", 0],
  ["Memory after the start", "MB", "started", 1],
  ["Memory after the messages", "MB", "after", 1],
  ["CPU per message", "ms", "event", 3],
  ["One request", "ms", "request", 1],
  ["CPU per request", "ms", "requestCpu", 2],
];
const version = (name) => (name === "aypa" ? JSON.parse(readFileSync(join(root, "package.json"), "utf8")) : JSON.parse(readFileSync(join(here, "node_modules", name, "package.json"), "utf8"))).version;
const middle = (name, key) => results[name].map((result) => result[key]).sort((a, b) => a - b)[rounds >> 1];
const packages = [...new Set(names.map((name) => name.split(",")[0]))];
const row = (cells) => `| ${cells.join(" | ")} |`;
const text = [
  `Node.js ${process.version} on ${process.platform}, ${cpus()[0]?.model.trim()}. The middle of ${rounds} rounds with ${world.guilds} servers and ${world.events} messages.`,
  "",
  row(["", ...columns.map(([title, unit]) => `${title} (${unit})`)]),
  row(["---", ...columns.map(() => "---:")]),
  ...names.map((name) => row([name, ...columns.map(([, , key, digits]) => middle(name, key).toFixed(digits))])),
  "",
  row(["", "Version", "Packages", "Installed (MB)"]),
  row(["---", "---", "---:", "---:"]),
  ...packages.map((name) => {
    const { packages: count, size } = installed(name);
    return row([name, version(name), count, size.toFixed(1)]);
  }),
  "",
].join("\n");
console.log(text);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
if (process.env.OUTPUT) writeFileSync(process.env.OUTPUT, JSON.stringify({ node: process.version, platform: process.platform, cpu: cpus()[0]?.model, world, results }, null, 1));
