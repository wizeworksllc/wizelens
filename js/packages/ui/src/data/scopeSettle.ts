// The organization and project choices must agree: every number on a page is read with one, the picker shows the other.
import { ALL_PROJECTS } from "./projectScope";

export interface ScopeIds {
  org: string;
  project: string;
}

interface OrgLike {
  id: string;
  projects: { id: string }[];
}

/** The project's organization, when it is one project this person can open. */
const ownerOf = (orgs: readonly OrgLike[], project: string) => (project && project !== ALL_PROJECTS ? orgs.find((o) => o.projects.some((p) => p.id === project)) : undefined);

/** All of an organization's projects; with one, that one. */
const defaultProject = (org: OrgLike) => (org.projects.length === 1 ? org.projects[0]!.id : ALL_PROJECTS);

/** The choices made to agree: a new project brings its organization, a new organization its projects; unknown ids fall back to the first. */
export function settleScope(orgs: readonly OrgLike[], prev: ScopeIds, next: ScopeIds): ScopeIds {
  if (orgs.length === 0) return next;
  const owner = ownerOf(orgs, next.project);
  const projectLeads = owner && (next.project !== prev.project || next.org === prev.org);
  const org = (projectLeads ? owner : orgs.find((o) => o.id === next.org)) ?? owner ?? orgs[0]!;
  const keep = next.project === ALL_PROJECTS ? org.projects.length > 0 : org.projects.some((p) => p.id === next.project);
  return { org: org.id, project: keep ? next.project : defaultProject(org) };
}
