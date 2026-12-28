import { startProcesses } from "../../../dist/processes/index.js";

await startProcesses(new URL("app.mjs", import.meta.url), { processes: 2 });
console.log("ready");
