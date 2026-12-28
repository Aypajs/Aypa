// Started by reload.test.js in a copy of a small bot. Does what the test asks for, and answers.

import { testBot } from "AYPA/testing/index.js";
import client from "./client.js";

await client.load(new URL("./commands", import.meta.url), new URL("./events", import.meta.url));
const bot = await testBot(client);
const anna = bot.addMember({ name: "anna" });
process.on("message", async ({ id, name, args }) => {
  const actions = {
    use: async (command) => (await bot.command(command)).content,
    useAsAnna: async (command) => (await bot.command(command, { by: anna })).content,
    reload: async () => {
      const { syncError, ...result } = await client.reload();
      return { ...result, syncError: syncError?.message };
    },
    refuse: (on) => {
      if (on) bot.refuse("PUT", "/applications/*/commands");
      else bot.answer("PUT", "/applications/*/commands", () => []);
    },
    names: () => client.commands.map(({ name }) => name),
    sync: () => client.syncCommands(),
    published: () => bot.requests.filter(({ method, path }) => method === "PUT" && path.endsWith("/commands")).length,
    listeners: () => client.listenerCount("typingStart"),
  };
  try {
    process.send({ id, value: await actions[name](...args) });
  } catch (error) {
    process.send({ id, error: error.message });
  }
});
process.send({ id: 0 });
