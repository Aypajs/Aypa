import { button, command, component, row, select, UserError } from "aypa";
import { checkRoles, rolesOf, rows, roleMenus } from "../../utils/roles.js";

export default [
  command({
    name: "roles",
    category: "roles",
    description: "Let members pick their own roles in this channel",
    guildOnly: true,
    defaultMemberPermissions: ["ManageRoles"],
    botPermissions: ["ManageRoles"],
    options: {
      style: { type: "string", description: "A button for each role, or a menu", choices: ["buttons", "menu"], required: true },
    },
    async run(interaction, { style }) {
      const answer = await interaction.askForm({
        title: "Pick your own roles",
        fields: {
          text: { label: "What should it say?", style: "paragraph", value: "Pick your roles:", maxLength: 1500 },
          roles: { type: "role", label: "Which roles?", max: 25 },
        },
      });
      if (!answer) return;
      const roles = rolesOf(interaction.guild, answer.values.roles);
      await checkRoles(interaction, roles);

      const buttons = roles.map(({ id, name }) => button({ id: `roles:toggle:${id}`, label: name.slice(0, 80) }));
      // The ID of a button is too short for 25 roles, so they are saved.
      if (style === "menu") roleMenus.set(interaction.id, { roleIds: roles.map(({ id }) => id) });
      await answer.reply({
        content: answer.fields.text,
        components: style === "menu" ? [row(button({ id: `roles:choose:${interaction.id}`, label: "Choose roles", style: "primary" }))] : rows(buttons),
        allowedMentions: { users: [], roles: [] },
      });
    },
  }),

  component("roles:toggle:*", async (interaction, roleId) => {
    const { member } = interaction;
    if (!member) return;
    await interaction.defer({ ephemeral: true });
    const has = member.roleIds.includes(roleId);
    if (has) await member.removeRole(roleId);
    else await member.addRole(roleId);
    await interaction.editReply(has ? `You no longer have <@&${roleId}>.` : `You now have <@&${roleId}>.`);
  }),

  // Everyone gets a menu of their own, which shows what they have.
  component("roles:choose:*", async (interaction, menuId) => {
    const roles = rolesOf(interaction.guild, roleMenus.get(menuId).roleIds);
    if (!roles.length) throw new UserError("These roles do not exist anymore.");
    await interaction.reply({
      content: "Pick everything you want to have:",
      components: [
        row(
          select({
            id: `roles:pick:${menuId}`,
            placeholder: "None",
            min: 0,
            max: roles.length,
            options: roles.map(({ id, name }) => ({ label: name, value: id, default: interaction.member?.roleIds.includes(id) ?? false })),
          }),
        ),
      ],
      ephemeral: true,
    });
  }),

  component("roles:pick:*", async (interaction, menuId) => {
    const { member, values } = interaction;
    if (!member) return;
    // Changing many roles can take a while.
    await interaction.deferUpdate();
    for (const { id } of rolesOf(interaction.guild, roleMenus.get(menuId).roleIds)) {
      if (values.includes(id) === member.roleIds.includes(id)) continue;
      if (values.includes(id)) await member.addRole(id);
      else await member.removeRole(id);
    }
    await interaction.editReply({ content: "Your roles are saved.", components: [] });
  }),
];
