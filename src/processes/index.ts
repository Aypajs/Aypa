/**
 * Runs large bots in several processes.
 *
 * @module aypa/processes
 */
// First, because the description above would be lost with an import that has no types.
import { ProcessManager, type ProcessesOptions } from "./manager.js";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { doctorMode } from "../doctor/mode.js";
import { AypaError } from "../errors.js";
import { reloading } from "../reload/state.js";
import { isLinked } from "./link.js";

export type { ProcessCrash, ProcessesOptions, ProcessManager, ProcessManagerEvents } from "./manager.js";

/**
 * Starts a bot in several processes, and gives each of them a part of its servers. Resolves when all
 * of them are ready. Processes that crash start again by themselves.
 */
export async function startProcesses(file: string | URL, options: ProcessesOptions = {}): Promise<ProcessManager> {
  if (isLinked()) throw new AypaError("startProcesses() needs a file of its own, and the path of the one with your bot");
  if (doctorMode.examine) {
    // The bot itself is in the other file.
    await import(typeof file === "string" ? pathToFileURL(resolve(file)).href : file.href);
    return new Promise(() => {});
  }
  reloading.onlyRestarts = true;
  const manager = new ProcessManager(file, options);
  await manager.start();
  return manager;
}
