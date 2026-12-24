import type { HiddenRepo, PrListKey, PrProject } from 'orca'

export const IN_PROGRESS_SETTING = 'inProgressLabels'
/** The labels of the setting's text, as GitHub tells them apart: case does not count. Anything but text is an unread setting. */
export function inProgressLabels(setting: unknown): string[] {
  const names = (typeof setting === 'string' ? setting : 'WIP, DMG').split(',').map(name => name.trim()).filter(Boolean)
  return [...new Map(names.map(name => [name.toLowerCase(), name])).values()].slice(0, 10)
}

/** Whether this list leaves out the PRs with one of those labels. */
export const hidesLabels = (key: PrListKey) => key === 'review' || key === 'needsReview'

const MOST = 100

/** The order of projects: two of one name by their owner. */
export const byName = (a: HiddenRepo, b: HiddenRepo) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key)

/** Hidden repositories, newest first. Anything damaged is left out: its repository shows. */
export function hiddenRepos(saved: unknown): HiddenRepo[] {
  const repos = new Map<string, HiddenRepo>()
  for (const { key, name } of (Array.isArray(saved) ? saved : []).map(repo => (repo ?? {}) as Partial<HiddenRepo>))
    if (typeof key === 'string' && typeof name === 'string' && !repos.has(key)) repos.set(key, { key, name })
  return [...repos.values()].slice(0, MOST)
}

/** A list's project without the PRs (`owner/repo#number`) that were merged. Its count goes down with the rows that leave. */
export function withoutMerged(project: PrProject, merged: ReadonlySet<string>): PrProject {
  const rows = project.rows.filter(pr => !merged.has(`${project.key}#${pr.number}`))
  const gone = project.rows.length - rows.length
  return gone ? { ...project, rows, count: Math.max(rows.length, project.count - gone) } : project
}

/** A list's projects after the hidden ones changed: those hidden now leave, those shown again wait for their rows in their place. */
export function rehide(projects: PrProject[], before: HiddenRepo[], now: HiddenRepo[]): PrProject[] {
  const hidden = new Set(now.map(repo => repo.key))
  const back = before.filter(repo => !hidden.has(repo.key))
  const moved = new Set([...hidden, ...back.map(repo => repo.key)])
  const next = projects.filter(project => !moved.has(project.key))
  for (const { key, name } of back) {
    // Projects whose repository is unknown come last and have no owner in their key.
    const at = next.findIndex(project => !project.key.includes('/') || byName(project, { key, name }) > 0)
    next.splice(at < 0 ? next.length : at, 0, { key, name, count: 0, rows: [], next: null, error: null, loading: true })
  }
  return next
}
