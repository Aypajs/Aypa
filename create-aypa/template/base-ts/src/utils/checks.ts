import type { CommandCheck } from "aypa";

// Your own rules for commands. Add them to a command with: checks: [serverOwner]

export const serverOwner: CommandCheck = ({ guild, user }) =>
  guild?.ownerId === user.id || "Only the owner of this server can use this.";
