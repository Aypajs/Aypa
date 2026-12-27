import { Client } from "aypa";

const client = new Client(process.env.BOT_TOKEN, {
  intents: ["guilds"],
});

client.on("error", console.error);

await client.load(new URL("./commands", import.meta.url));
await client.connect();
await client.syncCommands();
console.log(`${client.user.tag} is online`);
