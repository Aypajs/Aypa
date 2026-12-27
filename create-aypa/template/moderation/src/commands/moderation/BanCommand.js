import { command } from "aypa";
import { checkRank } from "../../utils/moderation.js";

export default command({
  name: "ban",
  category: "moderation",
  description: "Ban a member",
  guildOnly: true,
  defaultMemberPermissions: ["BanMembers"],
  botPermissions: ["BanMembers"],
  options: {
    member: { type: "member", description: "Who to ban", required: true },
    reason: { type: "string", description: "Shown in the audit log", maxLength: 400 },
  },
  async run(interaction, { member, reason }) {
    checkRank(interaction, member);
    await member.ban({ reason });
    await interaction.reply(`${member} was banned.`);
  },
});
