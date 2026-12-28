// An imitation of Discord that sends as fast as it can. Runs in its own process, so that it does not slow the bot down.
import http from "node:http";
import { constants, createDeflate } from "node:zlib";
import { WebSocketServer } from "ws";

const { guilds, channels, roles, emojis, threads, members, events } = JSON.parse(process.argv[2]);
let last = 0;
const id = () => String((BigInt(++last) + 100_000_000_000n) << 22n);
const list = (length, make) => Array.from({ length }, (_, i) => make(i));
const user = () => ({ id: id(), username: `user${last}`, global_name: `User ${last}`, discriminator: "0", avatar: "a".repeat(32), public_flags: 0 });
const member = () => ({ user: user(), roles: [id(), id()], nick: null, avatar: null, joined_at: "2024-01-01T00:00:00.000000+00:00", premium_since: null, deaf: false, mute: false, flags: 0, pending: false });

const packets = [];
const add = (t, d) => packets.push(JSON.stringify({ t, s: packets.length + 2, op: 0, d }));
const world = list(guilds, () => {
  const guild = id();
  const overwrites = list(3, () => ({ id: id(), type: 0, allow: "1024", deny: "0" }));
  const own = list(channels, (i) => ({ id: id(), type: 0, name: `channel-${i}`, position: i, topic: null, nsfw: false, parent_id: null, permission_overwrites: overwrites, last_message_id: id(), rate_limit_per_user: 0, flags: 0 }));
  add("GUILD_CREATE", {
    id: guild, name: `Server ${guild}`, owner_id: id(), icon: "i".repeat(32), features: ["COMMUNITY", "NEWS"], member_count: members, large: true, joined_at: "2024-01-01T00:00:00.000000+00:00",
    roles: list(roles, (i) => ({ id: i ? id() : guild, name: `role ${i}`, color: 0, permissions: "1071698660929", position: i, hoist: false, managed: false, mentionable: false, flags: 0 })),
    emojis: list(emojis, (i) => ({ id: id(), name: `emoji_${i}`, roles: [], require_colons: true, managed: false, animated: false, available: true })),
    stickers: [], channels: own, presences: [], voice_states: [], stage_instances: [], guild_scheduled_events: [], soundboard_sounds: [],
    threads: list(threads, (i) => ({ id: id(), type: 11, name: `thread ${i}`, parent_id: own[0].id, owner_id: id(), message_count: 5, member_count: 2, thread_metadata: { archived: false, auto_archive_duration: 4320, archive_timestamp: "2024-01-01T00:00:00.000000+00:00", locked: false } })),
    members: list(members, member),
  });
  return { guild, channel: own[0].id };
});
const start = packets.length;
for (let i = 0; i < events; i++) {
  const { guild, channel } = world[i % world.length];
  const { user: author, ...rest } = member();
  add("MESSAGE_CREATE", { id: id(), channel_id: channel, guild_id: guild, content: `message ${i}: hello there, how are you?`, author, member: rest, timestamp: new Date().toISOString(), edited_timestamp: null, tts: false, mention_everyone: false, mentions: [], mention_roles: [], attachments: [], embeds: [], components: [], pinned: false, type: 0, flags: 0 });
}

const server = http.createServer((_, response) => {
  const url = `ws://127.0.0.1:${server.address().port}`;
  response.end(JSON.stringify({ url, shards: 1, session_start_limit: { total: 1000, remaining: 999, reset_after: 0, max_concurrency: 1 } }));
});
new WebSocketServer({ server, perMessageDeflate: false }).on("connection", (socket, request) => {
  const deflate = request.url.includes("compress") ? createDeflate() : undefined;
  let chunks = [];
  let bytes = 0;
  deflate?.on("data", (chunk) => chunks.push(chunk));
  const send = async (text) => {
    if (deflate) {
      deflate.write(text);
      await new Promise((resolve) => deflate.flush(constants.Z_SYNC_FLUSH, resolve));
      bytes += chunks.reduce((sum, { length }) => sum + length, 0);
      socket.send(Buffer.concat(chunks));
      chunks = [];
    } else {
      bytes += Buffer.byteLength(text);
      socket.send(text);
    }
    if (socket.bufferedAmount > 1_000_000) await new Promise((resolve) => setImmediate(resolve));
  };
  void send('{"op":10,"d":{"heartbeat_interval":45000}}');
  socket.on("message", async (data) => {
    const { op } = JSON.parse(data);
    if (op === 1) await send('{"op":11}');
    if (op !== 2) return;
    const me = { id: "1", username: "Bot", discriminator: "0", avatar: null };
    await send(JSON.stringify({ t: "READY", s: 1, op: 0, d: { user: me, guilds: world.map(({ guild }) => ({ id: guild, unavailable: true })), session_id: "s", resume_gateway_url: "ws://127.0.0.1" } }));
    for (const packet of packets.slice(0, start)) await send(packet);
  });
  process.on("message", async () => {
    bytes = 0;
    for (const packet of packets.slice(start)) await send(packet);
    process.send({ bytes });
  });
});
server.listen(0, "127.0.0.1", () => process.send({ url: `http://127.0.0.1:${server.address().port}` }));
