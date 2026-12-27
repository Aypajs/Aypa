// Your own rules for commands. Add them to a command with: checks: [serverOwner]

/** @type {import("aypa").CommandCheck} */
export const serverOwner = ({ guild, user }) =>
  guild?.ownerId === user.id || "Only the owner of this server can use this.";
