/**
 * What someone who is logged in may do. Only the owner has an account so far. To add a role, name it
 * here, list it on the sections it may open, and have `roleOf` in lib/accounts.ts say who has it.
 */
export type Role = 'owner';

/** The parts of the settings page, one for each feature of the site, and the roles that may see and change each. */
export const SECTIONS = [{ id: 'games', name: 'Games', roles: ['owner'] }] as const satisfies readonly { id: string; name: string; roles: readonly Role[] }[];

export type SectionId = (typeof SECTIONS)[number]['id'];

export const sectionsFor = (role: Role | null) => SECTIONS.filter(({ roles }) => role !== null && (roles as readonly Role[]).includes(role)).map(({ id, name }) => ({ id, name }));
export type Section = ReturnType<typeof sectionsFor>[number];
