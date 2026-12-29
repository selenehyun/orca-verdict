import type { HiddenRepo, PrProject, PrSearchHit } from 'orca'
import { parsePrUrl } from './gh-model'

export const SEARCH_PAGE = 20
export const SEARCH_LIMIT = 1_000
export const SEARCH_PAUSE = 300

export function searchInput(input: string) {
  const query = input.trim()
  const address = parsePrUrl(query)
  const numeric = /^#?(\d+)$/.exec(query)?.[1]
  const number = address?.number ?? Number(numeric)
  return {
    query,
    ...(address && { key: `${address.owner}/${address.repo}`.toLowerCase() }),
    number: Number.isInteger(number) && number > 0 && number <= 2_147_483_647 ? number : undefined
  }
}

export function namedProjects<T extends HiddenRepo>(input: string, projects: T[]): T[] {
  const name = input.toLowerCase()
  return projects.filter(p => p.name.toLowerCase() === name || p.key.toLowerCase() === name || p.key.split('/')[1] === name)
}

const scope = (projects: HiddenRepo[]) => `(${projects.map(({ key }) => `repo:${key}`).join(' OR ')})`

export function textSearch(input: string, projects: HiddenRepo[], section: 'open' | 'closed'): string | undefined {
  // GitHub ignores most punctuation. Strip query syntax before quoting, including characters GitHub can't escape reliably.
  const words = Array.from(input.replace(/[^\p{L}\p{M}\p{N}_-]+/gu, ' ').trim()).slice(0, 120).join('')
  if (!projects.length || !/[\p{L}\p{N}]/u.test(words)) return
  const named = searchInput(input).number === undefined ? namedProjects(input, projects) : []
  if (named.length) return `${scope(named)} is:pr is:${section} sort:updated-desc`
  const matched = projects.filter(p => `${p.name} ${p.key}`.toLowerCase().includes(input.toLowerCase()))
  const alternatives = [`"${words}" in:title`]
  const login = input.replace(/^@/, '')
  if (/^(?:app\/)?[a-z\d][a-z\d-]{0,38}$/i.test(login)) alternatives.push(`author:${login}`)
  if (matched.length) alternatives.push(scope(matched))
  return `${scope(projects)} AND is:pr AND is:${section} AND (${alternatives.join(' OR ')}) sort:updated-desc`
}

export function localHits(projects: PrProject[], input: string): PrSearchHit[] {
  const { query, key, number } = searchInput(input)
  if (!query) return []
  const named = !key && number === undefined ? namedProjects(query, projects) : []
  return (named.length ? named : projects).flatMap(project => project.rows.flatMap(pr =>
    (key ? key === project.key && number === pr.number : number === pr.number ||
      `${project.name} ${project.key} ${pr.title} #${pr.number} ${pr.author}`.toLowerCase().includes(query.toLowerCase()) ||
      (number !== undefined && pr.title.includes(String(number))))
      ? [{ ...pr, key: project.key, project: project.name }] : []))
}

/** Keep the immediate matches in place and take GitHub's metadata for any duplicate. */
export function combineHits(remote: PrSearchHit[], loaded: PrSearchHit[]): PrSearchHit[] {
  const id = (pr: PrSearchHit) => `${pr.key}#${pr.number}`
  return [...new Map([...loaded, ...remote].map(pr => [id(pr), pr])).values()]
}

export function currentSearch<T>(read: (value: T, signal: AbortSignal) => Promise<void>) {
  let controller: AbortController | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  return (value?: T, pause = SEARCH_PAUSE) => {
    clearTimeout(timer)
    controller?.abort()
    if (value === undefined) return
    const { signal } = controller = new AbortController()
    if (pause) timer = setTimeout(() => { void read(value, signal) }, pause)
    else void read(value, signal)
  }
}
