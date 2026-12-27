import client from "./client/client.js";

await client.load(new URL("./commands", import.meta.url), new URL("./events", import.meta.url));
await client.connect();
await client.syncCommands();
