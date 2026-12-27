import { UserError } from "aypa";

/**
 * Stops the command if the person may not do something to this member.
 * @param {import("aypa").CommandInteraction} interaction
 * @param {import("aypa").Member | undefined} member
 * @returns {asserts member is import("aypa").Member}
 */
export function checkRank(interaction, member) {
  if (!member) throw new UserError("They are not in this server.");
  if (!interaction.member?.outranks(member)) throw new UserError("Your highest role has to be above theirs.");
}
