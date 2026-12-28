// "aypa doctor" loads this before the bot.
import { examine, explain, type Finding } from "./examine.js";
import { doctorMode } from "./mode.js";

const report = (findings: Finding[]) => process.send?.(findings, () => process.exit());

doctorMode.examine = async (client, way) => {
  report(await examine(client, way).catch((error: Error): Finding[] => [{ state: "bad", text: `Discord answered with an error: ${error.message}` }]));
  // The bot must not go on.
  return new Promise<never>(() => {});
};
process.once("uncaughtException", (error) => report([explain(error)]));
