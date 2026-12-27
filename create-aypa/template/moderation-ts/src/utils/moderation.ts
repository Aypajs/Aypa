import { type CommandInteraction, type Member, UserError } from "aypa";

/** Stops the command if the person may not do something to this member. */
export function checkRank(interaction: CommandInteraction, member: Member | undefined): asserts member is Member {
  if (!member) throw new UserError("They are not in this server.");
  if (!interaction.member?.outranks(member)) throw new UserError("Your highest role has to be above theirs.");
}
