import type { Client } from "./client.js";
import type { GatewayPayload } from "./gateway/payload.js";
import type { Method, RequestOptions } from "./rest/rest.js";
import type { GatewayPacket, RawInteraction } from "./types/index.js";

/** What stands in for Discord in tests. */
export interface Simulation {
  connect(): void;
  request(method: Method, path: string, options: RequestOptions): Promise<unknown>;
  /** Runs something that the test has to wait for. */
  track(name: string, run: () => Promise<void>): Promise<void>;
  /** Answers a request for members with an event. */
  sendMembers(guildId: string, body: object): void;
  /** Takes what the bot sends with `guild.shard.send()`. */
  send(payload: GatewayPayload): void;
}

/** How a simulation reaches into its client. */
export interface ClientAccess {
  /** Handles an event as if Discord had sent it. */
  receive(packet: GatewayPacket): void;
  /** The same for a command, click or form. Resolves when the handler is done. */
  interact(raw: RawInteraction): Promise<void>;
}

/** Set once "aypa/testing" is imported. From then on, nothing reaches Discord. */
export const testMode: { simulate?: (client: Client, access: ClientAccess) => Simulation; ownerOfWebhook?: (path: string) => Pick<Simulation, "request"> | undefined } = {};
