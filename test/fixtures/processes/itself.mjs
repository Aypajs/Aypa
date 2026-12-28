import { startProcesses } from "../../../dist/processes/index.js";

await startProcesses(new URL(import.meta.url), { processes: 2 });
