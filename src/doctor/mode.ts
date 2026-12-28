import type { Client } from "../client.js";

/** Set while `aypa doctor` looks at a bot. The bot then does not connect, and changes nothing on Discord. */
export const doctorMode: { examine?: (client: Client, way: "connect" | "listen") => Promise<never> } = {};
