// The same small bot with every package: it reads messages, and answers in a channel.
import { once } from "node:events";
import http from "node:http";
import https from "node:https";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const token = "MQ.x.y";
/** Servers, members, emojis, messages and their text. */
const INTENTS = 1 | 2 | 8 | 512 | 32768;
const intents = ["guilds", "guildMembers", "guildMessages", "guildExpressions", "messageContent"];

/** These two only talk to HTTPS addresses, so their requests are sent to the imitation here. */
function redirect(url) {
  const { request } = http;
  const { port } = new URL(url);
  https.request = (options, callback) => request({ ...options, agent: undefined, port }, callback);
  return Number(port);
}

const aypa = (cache) => ({
  load: () => import("../../dist/index.js"),
  async create({ Client }, url, onMessage) {
    const client = new Client(token, { intents, rest: { baseURL: url }, cache: await cache?.() });
    client.on("messageCreate", (message) => onMessage(message.content, message.author.username));
    return {
      start: () => client.connect(),
      servers: () => client.guilds.size,
      send: (channelId) => client.sendMessage(channelId, "hi"),
    };
  },
});

const discordjs = (makeOptions) => ({
  load: () => require("discord.js"),
  create(library, url, onMessage) {
    const client = new library.Client({ intents: INTENTS, rest: { api: url }, ...makeOptions?.(library) });
    client.on("messageCreate", (message) => onMessage(message.content, message.author.username));
    return {
      async start() {
        const ready = once(client, "clientReady");
        await client.login(token);
        await ready;
      },
      servers: () => client.guilds.cache.size,
      send: (channelId) => client.channels.cache.get(channelId).send("hi"),
    };
  },
});

/** The first part of each name is the package. */
export const bots = {
  "aypa": aypa(),
  "aypa, with members and messages": aypa(() => ({ members: true, messages: 200 })),
  "aypa, with a file": aypa(async () => {
    const { cacheFile } = await import("../../dist/storage/index.js");
    return { members: { limit: 10 }, messages: 5, store: cacheFile(join(tmpdir(), `aypa-bench-${process.pid}.sqlite`)) };
  }),
  "discord.js": discordjs(),
  "discord.js, without members and messages": discordjs(({ Options }) => ({
    makeCache: Options.cacheWithLimits({
      ...Options.DefaultMakeCacheSettings,
      MessageManager: 0,
      GuildMemberManager: { maxSize: 0, keepOverLimit: (member) => member.id === "1" },
      UserManager: { maxSize: 0, keepOverLimit: (user) => user.id === "1" },
    }),
  })),
  "eris": {
    load: () => require("eris"),
    create({ Client }, url, onMessage) {
      const client = new Client(`Bot ${token}`, { intents: INTENTS, rest: { domain: "127.0.0.1", port: redirect(url), baseURL: "", https: false } });
      client.on("messageCreate", (message) => onMessage(message.content, message.author.username));
      client.on("error", console.error);
      return {
        async start() {
          const ready = once(client, "ready");
          await client.connect();
          await ready;
        },
        servers: () => client.guilds.size,
        send: (channelId) => client.createMessage(channelId, "hi"),
      };
    },
  },
  "oceanic.js": {
    load: () => require("oceanic.js"),
    create({ Client }, url, onMessage) {
      const client = new Client({ auth: `Bot ${token}`, gateway: { intents: INTENTS }, rest: { baseURL: url } });
      client.on("messageCreate", (message) => onMessage(message.content, message.author.username));
      client.on("error", console.error);
      return {
        async start() {
          const ready = once(client, "ready");
          await client.connect();
          await ready;
        },
        servers: () => client.guilds.size,
        send: (channelId) => client.rest.channels.createMessage(channelId, { content: "hi" }),
      };
    },
  },
  "seyfert": {
    load: () => require("seyfert"),
    create({ Client, ApiHandler, createEvent }, url, onMessage) {
      redirect(url);
      const client = new Client({ getRC: () => ({ token, intents: INTENTS, locations: { base: "." } }) });
      client.setServices({ rest: new ApiHandler({ token, domain: url, baseUrl: "api/v10" }) });
      const ready = new Promise((resolve) => {
        client.events.set([
          createEvent({ data: { name: "botReady" }, run: () => resolve() }),
          createEvent({ data: { name: "messageCreate" }, run: (message) => onMessage(message.content, message.author.username) }),
        ]);
      });
      return {
        async start() {
          await client.start();
          await ready;
        },
        servers: () => client.cache.guilds.count(),
        send: (channelId) => client.messages.write(channelId, { content: "hi" }),
      };
    },
  },
};
