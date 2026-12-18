// 리뷰 스킬 the agent cannot report: a skill with `disable-model-invocation: true` is left out of the list
// Claude Code gives the model, so only a person can run it (/name). The worker reads the skill folders'
// SKILL.md frontmatter for review-type skills and marks those user-only; the editor merges them into the
// agent's report by name (src/skills.ts mergeSkills).
import { readdir, readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Skill } from './skills'

/** The frontmatter keys a skill list needs: one-line values, or a `|` / `>` block of indented lines. */
export function frontmatter(text: string): Record<string, string> {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
  if (!m) return {}
  const out: Record<string, string> = {}
  const lines = m[1].split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const kv = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(lines[i])
    if (!kv) continue
    let v = kv[2].trim()
    // A `|` / `>` block, or a plain value continued on indented lines: joined into one line.
    const block: string[] = /^[|>][-+]?$/.test(v) ? [] : [v]
    while (i + 1 < lines.length && /^\s+\S|^\s*$/.test(lines[i + 1])) block.push(lines[++i].trim())
    v = block.filter(Boolean).join(' ')
    out[kv[1]] = v.replace(/^(['"])([\s\S]*)\1$/, '$2')
  }
  return out
}

/** Review-type by its name or description; kept simple on purpose (the agent's own report is the main list). */
export const isReviewSkill = (name: string, description: string) =>
  /review|audit|lint|security|verif/i.test(name) || /\b(code ?review|review(s|ing)?\b.{0,20}\b(code|change|diff|branch|PR|pull request)|audit)|코드 리뷰|리뷰|코드 검토|보안 검토/i.test(description)

type Found = Skill & { userOnly?: true }
async function readSkills(dir: string, prefix = ''): Promise<Found[]> {
  const names = await readdir(dir).catch(() => [] as string[])
  const out: Found[] = []
  for (const d of names) {
    const text = await readFile(join(dir, d, 'SKILL.md'), 'utf8').catch(() => undefined)
    if (text === undefined) continue
    const fm = frontmatter(text)
    const name = `${prefix}${fm.name?.trim() || d}`
    const description = (fm.description ?? '').trim().slice(0, 300)
    if (!isReviewSkill(name, description)) continue
    out.push({ name, description, ...(/^true$/i.test(fm['disable-model-invocation'] ?? '') ? { userOnly: true as const } : {}) })
  }
  return out
}

type Installed = { plugins?: Record<string, { scope?: string; projectPath?: string; installPath?: string }[]> }
const json = async <T>(path: string): Promise<T | undefined> => {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as T
  } catch {
    return undefined
  }
}
/** Installed Claude Code plugins' skills, as plugin:name: user scope, or project scope for this workspace;
 *  not one the settings turn off (enabledPlugins false). */
async function pluginSkills(config: string, workspace: string): Promise<Found[]> {
  const data = (await json<Installed>(join(config, 'plugins', 'installed_plugins.json'))) ?? {}
  const off = { ...(await json<{ enabledPlugins?: Record<string, boolean> }>(join(config, 'settings.json')))?.enabledPlugins, ...(await json<{ enabledPlugins?: Record<string, boolean> }>(join(workspace, '.claude', 'settings.json')))?.enabledPlugins }
  const out: Found[] = []
  for (const [key, installs] of Object.entries(data.plugins ?? {})) {
    if (off[key] === false) continue
    const at = (Array.isArray(installs) ? installs : []).find((x) => x.installPath && (x.scope !== 'project' || x.projectPath === workspace))
    if (at?.installPath) out.push(...(await readSkills(join(at.installPath, 'skills'), `${key.split('@')[0]}:`)))
  }
  return out
}

/** Review-type skills in the folders `agent` reads for `workspace`; the first of a name wins (project first). */
export async function scanSkills(workspace: string, agent: string, env: Record<string, string | undefined> = process.env, home = homedir()): Promise<Found[]> {
  const found: Found[] = []
  if (agent === 'codex') {
    for (const d of [join(workspace, '.agents', 'skills'), join(home, '.agents', 'skills')]) found.push(...(await readSkills(d)))
  } else {
    const configs = [...new Set([env.CLAUDE_CONFIG_DIR, join(home, '.claude')].filter((x): x is string => !!x))]
    found.push(...(await readSkills(join(workspace, '.claude', 'skills'))))
    for (const c of configs) found.push(...(await readSkills(join(c, 'skills'))))
    for (const c of configs) found.push(...(await pluginSkills(c, workspace)))
  }
  // Typing /name is Claude Code's way to run a skill only a person may start; codex has none of that.
  const uniq = found.filter((s, i) => found.findIndex((x) => x.name === s.name) === i)
  return agent === 'codex' ? uniq.map(({ name, description }) => ({ name, description })) : uniq
}
