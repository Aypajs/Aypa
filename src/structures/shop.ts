import type { Client } from "../client.js";
import type { RawEntitlement, RawSku, RawSubscription } from "../types/index.js";
import { createdAt } from "./snowflake.js";

const AVAILABLE = 1 << 2;
const FOR_GUILDS = 1 << 7;
const FOR_USERS = 1 << 8;

/** Discord makes one of these for every subscription, and does not use them yet. */
export const SUBSCRIPTION_GROUP = 6;
const PRODUCT_TYPES: Record<number, ProductType> = { 2: "durable", 3: "consumable", 5: "subscription" };

/** Bought once and kept, bought to be used up, or paid for again and again. */
export type ProductType = "durable" | "consumable" | "subscription" | "unknown";

/** Something that the bot sells. Discord calls it a SKU. */
export class Product {
  constructor(
    /** The data exactly as Discord sent it. */
    readonly raw: RawSku,
  ) {}

  /** The ID of the product. */
  get id(): string {
    return this.raw.id;
  }

  /** The name of the product. */
  get name(): string {
    return this.raw.name;
  }

  /** Whether it is bought once or a subscription. */
  get type(): ProductType {
    return PRODUCT_TYPES[this.raw.type] ?? "unknown";
  }

  /** Whether people can buy it right now. */
  get available(): boolean {
    return (this.raw.flags & AVAILABLE) !== 0;
  }

  /** Who gets a subscription: the person, or everyone in one server. Null for other products. */
  get subscriber(): "user" | "guild" | null {
    if (this.raw.flags & FOR_GUILDS) return "guild";
    return this.raw.flags & FOR_USERS ? "user" : null;
  }

  /** Its page in Discord's store. */
  get url(): string {
    return `https://discord.com/application-directory/${this.raw.application_id}/store/${this.id}`;
  }
}

export interface FetchPurchasesOptions {
  /** Only what this person has. */
  userId?: string;
  /** Only what this server has. */
  guildId?: string;
  /** The IDs of the products. */
  productIds?: readonly string[];
  /** Also those that have ended. Default: false. */
  ended?: boolean;
  /** From 1 to 100. Default: 100. */
  limit?: number;
  /** Only purchases before this ID. */
  before?: string;
  /** Only purchases after this ID. */
  after?: string;
}

export interface TestPurchaseOptions {
  /** The ID of the product. */
  productId: string;
  /** Who gets it. Use either `userId` or `guildId`, whichever the product is for. */
  userId?: string;
  /** The ID of the server. */
  guildId?: string;
}

/** That someone has a product. Discord calls it an entitlement. */
export class Purchase {
  readonly #client: Client;

  constructor(
    client: Client,
    /** The data exactly as Discord sent it. */
    readonly raw: RawEntitlement,
  ) {
    this.#client = client;
  }

  /** The ID of the purchase. */
  get id(): string {
    return this.raw.id;
  }

  /** The ID of the product. */
  get productId(): string {
    return this.raw.sku_id;
  }

  /** The ID of the user. */
  get userId(): string | null {
    return this.raw.user_id ?? null;
  }

  /** The server that has it. Null if it is for one person. */
  get guildId(): string | null {
    return this.raw.guild_id ?? null;
  }

  /** Null for test purchases. */
  get startsAt(): Date | null {
    return this.raw.starts_at ? new Date(this.raw.starts_at) : null;
  }

  /** Null as long as it has no end, which is also the case for running subscriptions. */
  get endsAt(): Date | null {
    return this.raw.ends_at ? new Date(this.raw.ends_at) : null;
  }

  /** Whether a consumable product was used up, see `consume()`. */
  get consumed(): boolean {
    return this.raw.consumed ?? false;
  }

  /** Whether they have it right now: it was not taken back, used up, and has not ended. */
  get active(): boolean {
    const { startsAt, endsAt } = this;
    const now = Date.now();
    return !this.raw.deleted && !this.consumed && !(startsAt && startsAt.getTime() > now) && !(endsAt && endsAt.getTime() <= now);
  }

  /** Marks a consumable product as used up, so that the person can buy it again. */
  async consume(): Promise<void> {
    await this.#client.rest.post(`${this.#path}/consume`);
  }

  /** Takes a test purchase back. Does not work for real ones. */
  async delete(): Promise<void> {
    await this.#client.rest.delete(this.#path);
  }

  get #path(): string {
    return `/applications/${this.raw.application_id}/entitlements/${this.id}`;
  }
}

/** Whether a purchase list contains a product that someone has right now. */
export function owns(purchases: readonly Purchase[], productId: string): boolean {
  return purchases.some((purchase) => purchase.productId === productId && purchase.active);
}

/**
 * Someone's payments for a subscription. Do not use it to decide what they get, because payments can
 * be late. Use purchases for that.
 */
export class Subscription {
  constructor(
    /** The data exactly as Discord sent it. */
    readonly raw: RawSubscription,
  ) {}

  /** The ID of the subscription. */
  get id(): string {
    return this.raw.id;
  }

  /** The ID of the user. */
  get userId(): string {
    return this.raw.user_id;
  }

  /** The IDs of the products. */
  get productIds(): readonly string[] {
    return this.raw.sku_ids;
  }

  /** "ending" means that it was canceled, but is paid until the end of the period. */
  get status(): "active" | "inactive" | "ending" {
    return (["active", "inactive", "ending"] as const)[this.raw.status] ?? "inactive";
  }

  /** When it began. */
  get createdAt(): Date {
    return createdAt(this.id);
  }

  /** When the time that they paid for began. */
  get periodStart(): Date {
    return new Date(this.raw.current_period_start);
  }

  /** When the time that is paid for ends. */
  get periodEnd(): Date {
    return new Date(this.raw.current_period_end);
  }

  /** When it was canceled. Null if it was not. */
  get canceledAt(): Date | null {
    return this.raw.canceled_at ? new Date(this.raw.canceled_at) : null;
  }
}
