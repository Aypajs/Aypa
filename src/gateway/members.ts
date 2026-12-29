import { AypaError } from "../errors.js";
import type { Member } from "../structures/member.js";
import type { GatewayEvents } from "../types/index.js";

/** The gateway's number for asking for members. */
export const REQUEST_MEMBERS = 8;
/** How long Discord can take for the next part of an answer. */
const TIMEOUT = 30_000;

interface Request {
  members: Member[];
  /** How many parts have arrived. */
  parts: number;
  timer?: NodeJS.Timeout;
  resend(): void;
  resolve(members: Member[]): void;
  reject(error: Error): void;
}

/** Asks for the members of servers over the gateway, and puts the parts of each answer together. */
export class MemberRequests {
  readonly #send: (guildId: string, body: object) => Promise<boolean>;
  readonly #requests = new Map<string, Request>();
  #count = 0;

  /** `send` resolves with false if the connection was lost before it could send. */
  constructor(send: (guildId: string, body: object) => Promise<boolean>) {
    this.#send = send;
  }

  load(guildId: string, body: object): Promise<Member[]> {
    // Different from what bots use in `guild.shard.send()`.
    const nonce = `aypa-${++this.#count}`;
    return new Promise((resolve, reject) => {
      const send = async () => {
        try {
          const sent = await this.#send(guildId, { guild_id: guildId, ...body, nonce });
          if (!this.#requests.has(nonce)) return;
          if (sent) this.#wait(nonce);
          else this.#fail(nonce, "The connection to Discord was lost while loading members");
        } catch (error) {
          this.#fail(nonce, (error as Error).message);
        }
      };
      this.#requests.set(nonce, { members: [], parts: 0, resend: () => void send(), resolve, reject });
      void send();
    });
  }

  receive({ nonce = "", chunk_count }: GatewayEvents["GUILD_MEMBERS_CHUNK"], members: readonly Member[]): void {
    const request = this.#requests.get(nonce);
    if (!request) return;
    for (const member of members) request.members.push(member);
    if (++request.parts < chunk_count) return this.#wait(nonce);
    this.#remove(nonce);
    request.resolve(request.members);
  }

  /** Discord allows all members of a server only once every 30 seconds. */
  rateLimited({ opcode, retry_after, meta }: GatewayEvents["RATE_LIMITED"]): void {
    const request = opcode === REQUEST_MEMBERS && this.#requests.get(meta?.nonce ?? "");
    if (!request) return;
    clearTimeout(request.timer);
    request.timer = setTimeout(request.resend, retry_after * 1000);
  }

  cancelAll(): void {
    for (const nonce of [...this.#requests.keys()]) this.#fail(nonce, "The client was closed while loading members");
  }

  #wait(nonce: string): void {
    const request = this.#requests.get(nonce)!;
    clearTimeout(request.timer);
    request.timer = setTimeout(() => this.#fail(nonce, "Discord did not send the members in time"), TIMEOUT);
  }

  #fail(nonce: string, message: string): void {
    const request = this.#requests.get(nonce);
    this.#remove(nonce);
    request?.reject(new AypaError(message));
  }

  #remove(nonce: string): void {
    clearTimeout(this.#requests.get(nonce)?.timer);
    this.#requests.delete(nonce);
  }
}
