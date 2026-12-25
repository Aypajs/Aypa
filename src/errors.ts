/** Base class of every error thrown by Aypa. */
export class AypaError extends Error {
  override name = "AypaError";
}

/** Discord answered a request with an error. */
export class DiscordAPIError extends AypaError {
  override name = "DiscordAPIError";

  constructor(
    /** HTTP status code. */
    readonly status: number,
    /** Discord's own JSON error code, or 0 when it sent none. */
    readonly code: number,
    readonly method: string,
    /** The endpoint, with IDs and tokens replaced by placeholders. */
    readonly route: string,
    message: string,
    /** Per-field validation errors, exactly as Discord sent them. */
    readonly errors?: unknown,
  ) {
    const details = describe(errors).join("; ");
    super(`${method} ${route} failed (${status}): ${message}${details && ` - ${details}`}`);
  }
}

/** A request would have had to wait longer than `rest.maxWait` for a rate limit. */
export class RateLimitError extends AypaError {
  override name = "RateLimitError";

  constructor(
    readonly method: string,
    readonly route: string,
    /** Milliseconds until the limit resets. */
    readonly retryAfter: number,
  ) {
    super(`${method} ${route} is rate limited for another ${Math.ceil(retryAfter / 1000)}s`);
  }
}

/** The gateway connection failed in a way that reconnecting cannot fix. */
export class GatewayError extends AypaError {
  override name = "GatewayError";

  constructor(
    /** Gateway close code. */
    readonly code: number,
    message: string,
  ) {
    super(message);
  }
}

/** Flattens Discord's nested validation errors into `field: reason` strings. */
function describe(errors: unknown, path = ""): string[] {
  if (typeof errors !== "object" || errors === null) return [];
  return Object.entries(errors).flatMap(([key, value]) =>
    key === "_errors" && Array.isArray(value)
      ? value.map((e: { message?: string }) => `${path || "body"}: ${e.message}`)
      : describe(value, path ? `${path}.${key}` : key),
  );
}
