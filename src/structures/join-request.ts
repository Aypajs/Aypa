import type { Client } from "../client.js";
import { AypaError } from "../errors.js";
import { segment } from "../rest/route.js";
import type { RawJoinRequest, RawJoinRequestField } from "../types/index.js";
import { User } from "./user.js";

const STATUSES = { STARTED: "started", SUBMITTED: "waiting", REJECTED: "rejected", APPROVED: "approved" } as const;

/** Where a request to join stands. "started" means that the person has not sent it yet. */
export type JoinRequestStatus = (typeof STATUSES)[keyof typeof STATUSES];

export interface FetchJoinRequestsOptions {
  /** Only requests that stand here. Default: "waiting". */
  status?: Exclude<JoinRequestStatus, "started">;
  /** Up to 100. */
  limit?: number;
  /** Only requests from before this request ID. */
  before?: string;
  /** Only requests from after this request ID. */
  after?: string;
}

/** Someone who wants to join a server where the team decides who gets in. */
export class JoinRequest {
  readonly #client: Client;

  constructor(
    client: Client,
    /** The data exactly as Discord sent it. */
    readonly raw: RawJoinRequest,
  ) {
    this.#client = client;
  }

  /** The ID of the request. */
  get id(): string {
    return this.raw.id;
  }

  /** The ID of the server. */
  get guildId(): string {
    return this.raw.guild_id;
  }

  /** The ID of who wants to join. */
  get userId(): string {
    return this.raw.user_id;
  }

  /** Who wants to join. Null if Discord did not send it. */
  get user(): User | null {
    return this.raw.user ? new User(this.raw.user) : null;
  }

  /** Where the request stands. */
  get status(): JoinRequestStatus {
    return STATUSES[this.raw.application_status ?? "STARTED"];
  }

  /** When the person asked. */
  get createdAt(): Date {
    return new Date(this.raw.created_at);
  }

  /** When someone decided. Null if nobody has. */
  get reviewedAt(): Date | null {
    return this.raw.reviewed_at ? new Date(this.raw.reviewed_at) : null;
  }

  /** Why it was rejected. */
  get rejectionReason(): string | null {
    return this.raw.rejection_reason;
  }

  /** The questions of the server, and what the person answered. Rules that they accepted have "Yes". */
  get answers(): { question: string; answer: string }[] {
    return (this.raw.form_responses ?? []).map((field) => ({ question: field.label ?? "", answer: readAnswer(field) }));
  }

  /** Lets the person in. */
  approve(): Promise<JoinRequest> {
    return this.#decide({ action: "APPROVED" });
  }

  /** Turns the person down. The reason can have up to 160 characters. */
  async reject(reason?: string): Promise<JoinRequest> {
    if (reason && reason.length > 160) throw new AypaError(`The reason can have up to 160 characters, and this one has ${reason.length}`);
    return this.#decide({ action: "REJECTED", rejection_reason: reason });
  }

  async #decide(body: object): Promise<JoinRequest> {
    return new JoinRequest(this.#client, await this.#client.rest.patch<RawJoinRequest>(`/guilds/${this.guildId}/requests/${segment(this.id)}`, { body }));
  }
}

export function joinRequestsQuery({ status = "waiting", limit, before, after }: FetchJoinRequestsOptions) {
  // Discord does not tell bots about requests that were not sent yet.
  const { STARTED: _, ...known } = STATUSES;
  const entry = Object.entries(known).find(([, name]) => name === status);
  if (!entry) throw new AypaError(`"status" has to be one of ${Object.values(known).join(", ")}, got "${status}"`);
  return { status: entry[0], limit, before, after };
}

function readAnswer({ response, choices }: RawJoinRequestField): string {
  if (typeof response === "boolean") return response ? "Yes" : "No";
  if (typeof response === "number") return choices?.[response] ?? "";
  return response ?? "";
}
