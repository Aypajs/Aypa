import { AypaError } from "../errors.js";

/**
 * Splits a path into the route Discord groups limits by and the top-level resource
 * (channel, guild or webhook) that gets its own copy of the limit.
 */
export function parseRoute(path: string): { route: string; major: string } {
  const clean = path.split("?", 1)[0]!;
  const major = /^\/(?:(?:channels|guilds)\/\d+|(?:webhooks|interactions)\/\d+(?:\/[^/]+)?)/.exec(clean)?.[0] ?? "";
  const route = clean
    .replace(/^\/(webhooks|interactions)\/\d+\/[^/]+/, "/$1/:id/:token")
    .replace(/\/reactions\/.+/, "/reactions/:emoji")
    .replace(/^\/invites\/[^/]+/, "/invites/:code")
    .replace(/\/\d{16,20}(?=\/|$)/g, "/:id");
  return { route, major };
}

/** Escapes a value for use as one URL path segment. */
export function segment(value: string): string {
  if (typeof value !== "string" || !value || value === "." || value === "..") {
    throw new AypaError(`Expected a non-empty string, got ${JSON.stringify(value)}`);
  }
  return encodeURIComponent(value);
}
