import { command } from "aypa";
import { checkRank } from "../../utils/moderation.js";

export default command({
  name: "kick",
  category: "moderation",
  description: "Remove a member from the server",
  guildOnly: true,
  defaultMemberPermissions: ["KickMembers"],
  botPermissions: ["KickMembers"],
  options: {
    member: { type: "member", description: "Who to remove", required: true },
    reason: { type: "string", description: "Shown in the audit log", maxLength: 400 },
  },
  async run(interaction, { member, reason }) {
    checkRank(interaction, member);
    await member.kick(reason);
    await interaction.reply(`${member} was kicked.`);
  },
});
