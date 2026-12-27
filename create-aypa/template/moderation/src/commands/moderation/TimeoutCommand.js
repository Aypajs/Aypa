import { command } from "aypa";
import { checkRank } from "../../utils/moderation.js";

export default command({
  name: "timeout",
  category: "moderation",
  description: "Stop a member from writing and talking for a while",
  guildOnly: true,
  defaultMemberPermissions: ["ModerateMembers"],
  botPermissions: ["ModerateMembers"],
  options: {
    member: { type: "member", description: "Who gets the timeout", required: true },
    minutes: { type: "integer", description: "For how long", required: true, min: 1, max: 40_320 },
    reason: { type: "string", description: "Shown in the audit log", maxLength: 400 },
  },
  async run(interaction, { member, minutes, reason }) {
    checkRank(interaction, member);
    await member.timeout({ minutes, reason });
    await interaction.reply(`${member} has a timeout of ${minutes} minutes.`);
  },
});
