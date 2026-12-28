import http from "node:http";
import { constants, createDeflate } from "node:zlib";
import { WebSocketServer } from "ws";

/** Sends packets the way Discord compresses them: as one long stream, with every packet flushed. */
function compressed(ws) {
  const stream = createDeflate({ level: 6 });
  let chunks = [];
  stream.on("data", (chunk) => chunks.push(chunk));
  return (op, d, s = null, t = null) => {
    stream.write(JSON.stringify({ op, d, s, t }));
    stream.flush(constants.Z_SYNC_FLUSH, () => {
      ws.send(Buffer.concat(chunks));
      chunks = [];
    });
  };
}

export async function fake(handler = () => {}, opts = {}) {
  const conns = [],
    requests = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks).toString();
    const r = { method: req.method, url: req.url, headers: req.headers, body, at: performance.now() };
    requests.push(r);
    const send = (status, data, headers = {}) => {
      res.writeHead(status, { "content-type": "application/json", ...headers });
      res.end(data === undefined ? "" : typeof data === "string" ? data : JSON.stringify(data));
    };
    if (req.url === "/gateway/bot" && !opts.ownGateway)
      return send(200, {
        url: base.replace("http", "ws"),
        shards: 1,
        session_start_limit: { total: 1000, remaining: opts.remaining ?? 999, reset_after: 60000, max_concurrency: 1 },
      });
    handler(r, send, requests);
  });
  const wss = new WebSocketServer({ server });
  wss.on("connection", (ws, req) => {
    const c = {
      ws,
      url: req.url,
      got: [],
      send: (op, d, s = null, t = null) => ws.send(JSON.stringify({ op, d, s, t })),
    };
    if (req.url.includes("compress=zlib-stream")) c.send = compressed(ws);
    conns.push(c);
    c.send(10, { heartbeat_interval: opts.interval ?? 45000 });
    ws.on("message", (m) => {
      const p = JSON.parse(m);
      c.got.push(p);
      if (p.op === 1 && !opts.noAck) c.send(11);
      if (p.op === 2) (opts.onIdentify ?? ready)(c, conns);
      if (p.op === 6) (opts.onResume ?? ((c) => c.send(0, {}, 9, "RESUMED")))(c, conns);
    });
    ws.on("close", (code) => {
      c.closed = code;
    });
  });
  const ready = (c) =>
    c.send(
      0,
      {
        user: { id: "80351110224678912", username: "Bot", discriminator: "1234", avatar: null },
        guilds: (opts.guilds ?? []).map((id) => ({ id, unavailable: true })),
        session_id: "sess" + conns.length,
        resume_gateway_url: base.replace("http", "ws") + "/resume",
      },
      1,
      "READY",
    );
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    base,
    server,
    conns,
    requests,
    ready,
    close() {
      for (const c of wss.clients) c.terminate();
      server.closeAllConnections();
      server.close();
    },
  };
}
export const until = async (f, ms = 15000) => {
  const t = Date.now();
  while (!f()) {
    if (Date.now() - t > ms) throw new Error("timeout: " + f);
    await new Promise((r) => setTimeout(r, 5));
  }
};
