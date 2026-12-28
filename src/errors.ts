/** Base class of every error thrown by Aypa. */
export class AypaError extends Error {
  /** The name of the class. */
  override name = "AypaError";
}

/**
 * An error for the person who used a command, button or form, not for you. Throw it in a handler to
 * privately show them the message. It is not emitted as an "error" event.
 */
export class UserError extends AypaError {
  /** The name of the class. */
  override name = "UserError";
}

/** Someone used a command again before its cooldown was over. */
export class CooldownError extends UserError {
  /** The name of the class. */
  override name = "CooldownError";

  constructor(
    /** Milliseconds until they can use it again. */
    readonly retryAfter: number,
    message = (time: string) => `You can use this again ${time}.`,
  ) {
    // Discord shows this as "in 8 seconds", in the person's own language.
    super(message(`<t:${Math.ceil((Date.now() + retryAfter) / 1000)}:R>`));
  }
}

/** Discord answered a request with an error. */
export class DiscordAPIError extends AypaError {
  /** The name of the class. */
  override name = "DiscordAPIError";

  constructor(
    /** HTTP status code. */
    readonly status: number,
    /** Discord's own JSON error code, or 0 when it sent none. */
    readonly code: number,
    /** The HTTP method of the request. */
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
  /** The name of the class. */
  override name = "RateLimitError";

  constructor(
    /** The HTTP method of the request. */
    readonly method: string,
    /** The endpoint, with IDs and tokens replaced by placeholders. */
    readonly route: string,
    /** Milliseconds until the limit resets. */
    readonly retryAfter: number,
  ) {
    super(`${method} ${route} is rate limited for another ${Math.ceil(retryAfter / 1000)}s`);
  }
}

/** The gateway connection failed in a way that reconnecting cannot fix. */
export class GatewayError extends AypaError {
  /** The name of the class. */
  override name = "GatewayError";

  constructor(
    /** Gateway close code. */
    readonly code: number,
    message: string,
  ) {
    super(message);
  }
}

export function toError(error: unknown): Error {
  return error instanceof Error ? error : new AypaError(String(error), { cause: error });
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
