import { startProcesses } from "../../../dist/processes/index.js";
import { fake, until } from "../../fake.js";

/** A server that belongs to connection n, for any total above n and below 1000. */
export const guildOf = (n) => String(BigInt(n) << 22n);
const shardOf = (connection) => connection.got.find((packet) => packet.op === 2)?.d.shard ?? [0, 1];
export const APP = new URL("app.mjs", import.meta.url);

/** An imitation of Discord for a bot with one server per connection. */
export async function discord({ recommended = 1, concurrency = 16, remaining = 999, answer = () => false, identify = () => false } = {}) {
  const results = [];
  const server = await fake(
    (request, send) => {
      if (answer(request, send) !== false) return;
      if (request.url === "/result") results.push(JSON.parse(request.body));
      if (request.url !== "/gateway/bot") return send(200, {});
      send(200, {
        url: server.base.replace("http", "ws"),
        shards: recommended,
        session_start_limit: { total: 1000, remaining, reset_after: 60_000, max_concurrency: concurrency },
      });
    },
    {
      ownGateway: true,
      onIdentify(connection, all) {
        connection.at = performance.now();
        if (identify(connection, all) !== false) return;
        const [id] = shardOf(connection);
        const user = { id: "80351110224678912", username: "Bot", discriminator: "0", avatar: null };
        const guild = { id: guildOf(id), unavailable: true };
        connection.send(0, { user, guilds: [guild], session_id: `s${id}`, resume_gateway_url: `${server.base.replace("http", "ws")}/resume` }, 1, "READY");
        connection.send(0, { id: guild.id, name: `g${id}`, roles: [], channels: [], threads: [], member_count: 1 }, 2, "GUILD_CREATE");
      },
    },
  );
  const open = () => server.conns.filter((connection) => connection.at && connection.closed === undefined);
  return Object.assign(server, {
    open,
    shards: () => open().map(shardOf).sort(([a], [b]) => a - b),
    /** Calls a method of `client.processes` in the process with this connection. */
    async call(shard, method, ...args) {
      const before = results.length;
      const connection = open().find((one) => shardOf(one)[0] === shard);
      const author = { id: "80351110224678912", username: "u", discriminator: "0", avatar: null };
      connection.send(0, { id: "1", channel_id: "2", content: JSON.stringify({ method, args }), author, embeds: [], attachments: [] }, 5, "MESSAGE_CREATE");
      await until(() => results.length > before);
      const { value, error } = results.at(-1);
      if (error) throw new Error(error);
      return value;
    },
  });
}

/** Starts the bot, and stops everything after the test. */
export async function start(t, options, { file = APP, env = {}, ...world } = {}) {
  const server = await discord(world);
  Object.assign(process.env, env, { BASE: server.base });
  const clean = () => {
    for (const name of Object.keys(env)) delete process.env[name];
    server.close();
  };
  try {
    const manager = await startProcesses(file, options);
    t.after(async () => {
      await manager.close();
      clean();
    });
    return { server, manager };
  } catch (error) {
    clean();
    throw Object.assign(error, { server });
  }
}
