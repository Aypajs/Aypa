import { type CommandInteraction, type Guild, type Member, type Role, row, UserError } from "aypa";
import { storage } from "aypa/storage";

/** The roles of each menu, saved in the data folder. */
export const roleMenus = storage("role-menus", { roleIds: [] as string[] });

/** The roles with these IDs that still exist. */
export function rolesOf(guild: Guild | null, ids: readonly string[]): Role[] {
  return ids.flatMap((id) => guild?.roles.get(id) ?? []);
}

/** Buttons in rows of five, which is as many as fit. */
export function rows(buttons: Parameters<typeof row>) {
  return Array.from({ length: Math.ceil(buttons.length / 5) }, (_, i) => row(...buttons.slice(i * 5, i * 5 + 5)));
}

/** Stops the command if the person or the bot may not give out one of the roles. */
export async function checkRoles({ client, guild, member }: CommandInteraction, roles: readonly Role[]): Promise<void> {
  if (!guild || !member) throw new UserError("This only works in a server.");
  const bot = await guild.fetchMember(client.user.id);
  const top = (person: Member) => Math.max(0, ...rolesOf(guild, person.roleIds).map(({ position }) => position));
  for (const role of roles) {
    if (role.managed || role.id === guild.id) throw new UserError(`${role.name} cannot be given to members.`);
    if (member.id !== guild.ownerId && role.position >= top(member)) throw new UserError(`Your highest role has to be above ${role.name}.`);
    if (role.position >= top(bot)) throw new UserError(`Move my role above ${role.name} in the server settings first.`);
  }
}
