import type { Client } from "../client.js";
import type { ClientEvents } from "../client/events.js";
import { Guild } from "../structures/guild.js";
import { Purchase } from "../structures/shop.js";
import { User } from "../structures/user.js";
import type { RawEntitlement, RawGuild, RawUser } from "../types/index.js";

/** Someone added the app to a server or to their account. */
export interface AppInstall {
  /** Who added it. */
  user: User;
  /** The server, as Discord sent it and without its channels. Null if someone added the app to their account. */
  guild: Guild | null;
  /** What they allowed, such as "bot" and "applications.commands". */
  scopes: string[];
}

/** What Discord sends to a web address about the app itself. Its test request has no event. */
export interface RawAppEvent {
  /** 0 is a test, 1 is an event. Interactions have a type too, but not this version. */
  version: 1;
  application_id: string;
  type: 0 | 1;
  event?:
    | { type: "APPLICATION_AUTHORIZED"; timestamp: string; data: { integration_type?: 0 | 1; user: RawUser; scopes: string[]; guild?: RawGuild } }
    | { type: "APPLICATION_DEAUTHORIZED"; timestamp: string; data: { user: RawUser } }
    | { type: "ENTITLEMENT_CREATE" | "ENTITLEMENT_UPDATE" | "ENTITLEMENT_DELETE"; timestamp: string; data: RawEntitlement };
}

type AppEvents = Pick<ClientEvents, "appAdd" | "appRemove" | "purchaseCreate" | "purchaseUpdate" | "purchaseDelete">;

/** The name of an event, and what its listeners get. */
export type AppEvent = { [K in keyof AppEvents]: [K, ...AppEvents[K]] }[keyof AppEvents];

/** The event to emit. Undefined for tests, and for events that Aypa does not know. */
export function readAppEvent(client: Client, { event }: RawAppEvent): AppEvent | undefined {
  switch (event?.type) {
    case "APPLICATION_AUTHORIZED": {
      const { user, guild, scopes } = event.data;
      // Not remembered, because nothing would keep it up to date.
      return ["appAdd", { user: new User(user), guild: guild ? new Guild(client, guild) : null, scopes }];
    }
    case "APPLICATION_DEAUTHORIZED":
      return ["appRemove", new User(event.data.user)];
    case "ENTITLEMENT_CREATE":
      return ["purchaseCreate", new Purchase(client, event.data)];
    case "ENTITLEMENT_UPDATE":
      return ["purchaseUpdate", new Purchase(client, event.data)];
    case "ENTITLEMENT_DELETE":
      return ["purchaseDelete", new Purchase(client, event.data)];
    default:
      return undefined;
  }
}
