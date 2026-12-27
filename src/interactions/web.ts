import { createPublicKey, verify } from "node:crypto";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import { AypaError } from "../errors.js";

/** Far more than Discord sends for one interaction. */
const MAX_BODY = 4 * 1024 * 1024;

/** Checks that a request was signed by Discord. */
export type SignatureCheck = (headers: Headers, body: string) => boolean;

/** Takes the public key as Discord's developer portal shows it. */
export function signatureCheck(publicKey: string): SignatureCheck {
  if (!/^[0-9a-f]{64}$/i.test(publicKey)) {
    throw new AypaError('"publicKey" has to be the 64 characters from the "General Information" page of the Discord developer portal');
  }
  const x = Buffer.from(publicKey, "hex").toString("base64url");
  const key = createPublicKey({ key: { kty: "OKP", crv: "Ed25519", x }, format: "jwk" });
  return (headers, body) => {
    const signature = headers.get("x-signature-ed25519") ?? "";
    const timestamp = headers.get("x-signature-timestamp");
    if (!timestamp || !/^[0-9a-f]{128}$/i.test(signature)) return false;
    return verify(null, Buffer.from(timestamp + body), key, Buffer.from(signature, "hex"));
  };
}

/** Starts a web server that hands every request to `handle`. */
export async function serve(port: number, handle: (request: Request) => Promise<Response>): Promise<Server> {
  const { createServer } = await import("node:http");
  const server = createServer((request, response) => void answer(request, response, handle));
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, () => {
      server.off("error", reject);
      resolve();
    });
  });
  return server;
}

async function answer(incoming: IncomingMessage, outgoing: ServerResponse, handle: (request: Request) => Promise<Response>): Promise<void> {
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    for await (const chunk of incoming as AsyncIterable<Buffer>) {
      size += chunk.length;
      if (size > MAX_BODY) {
        outgoing.writeHead(413, { connection: "close" }).end();
        return;
      }
      chunks.push(chunk);
    }
  } catch {
    // The sender hung up.
    return;
  }
  const { method = "GET" } = incoming;
  const headers = new Headers();
  for (const name of ["x-signature-ed25519", "x-signature-timestamp"]) {
    const value = incoming.headers[name];
    if (typeof value === "string") headers.set(name, value);
  }
  const body = method === "GET" || method === "HEAD" ? undefined : Buffer.concat(chunks);
  const response = await handle(new Request("http://localhost/", { method, headers, body }));
  outgoing.writeHead(response.status, Object.fromEntries(response.headers)).end(await response.text());
}
