// 리뷰 스킬 ▾ (src/skills.ts): the header button whose popover lists the review skills the agent session
// reported, the run's chips (queued, running, done, failed) and the finding filter by skill. The list and
// the run live in the review file (the MCP tools and the worker write them); this module only reads them.
import type { Finding, Review } from '../src/format'
import { runActive, type SkillStatus } from '../src/skills'
import type { SkillsWhere } from '../src/protocol'
import { t, text as textOf } from '../src/i18n'
import { btn, h } from './github'

export type SkillsHost = {
  review(): Review | undefined
  /** The attached agent session (agent.attach), if any. */
  session(): { terminalId: string; agent: string } | undefined
  /** 에이전트 열기: focuses the session, or launches one. */
  openAgent(): Promise<void>
  where(): Omit<SkillsWhere, 'review'>
  render(): void
  flash(text: string): void
}

let host: SkillsHost
let open = false
const picked = new Set<string>()
/** Sessions asked for their list by this editor (a refresh asks again). */
const asked = new Set<string>()
let filter: string | undefined
let busy = false
/** Why the last ask did not reach the session; shown instead of the endless 받는 중. */
let failed = ''

export function mountSkills(next: SkillsHost) {
  host = next
  addEventListener('pointerdown', (e) => {
    if (open && !(e.target as Element | null)?.closest?.('.skills-wrap')) (open = false), host.render()
  })
  return { button, chips, filtered, sessionOpened }
}

const whereOf = (r: Review): SkillsWhere => ({ ...host.where(), review: { title: r.title, findingIds: r.findings.map((f) => f.id) } })
/** The session's own list: one another session reported does not count. */
const listOf = (r: Review) => {
  const s = host.session()
  return s && r.skills?.session === s.terminalId ? r.skills.list : undefined
}

async function ask(force = false) {
  const r = host.review()
  const s = host.session()
  if (!r || !s || (!force && (asked.has(s.terminalId) || listOf(r)))) return
  failed = ''
  asked.add(s.terminalId)
  await orca.plugin.request('skills.ask', { ...whereOf(r), session: s.terminalId }).catch((e: Error) => {
    asked.delete(s.terminalId) // the next open asks again
    failed = textOf(e.message)
    host.flash(failed)
  })
}
/** 에이전트 열기 pressed on the review screen: the new or focused session is asked for its skills. */
function sessionOpened() {
  void ask()
}

async function run() {
  const r = host.review()
  const s = host.session()
  if (!r || !s || busy) return
  const names = (listOf(r) ?? []).map((x) => x.name).filter((n) => picked.has(n))
  if (!names.length) return
  busy = true
  try {
    const out = await orca.plugin.request('skills.run', { ...whereOf(r), session: s.terminalId, names })
    host.flash(t('skills.sent', { agent: out.agent, name: names[0] }))
    open = false
    picked.clear()
  } catch (e) {
    host.flash(textOf((e as Error).message))
  } finally {
    busy = false
    host.render()
  }
}

function popover(r: Review): HTMLElement {
  const s = host.session()
  const list = listOf(r)
  const pop = h('div', { class: 'skills-pop', role: 'dialog', 'aria-label': t('skills.aria') })
  pop.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      open = false
      host.render()
      ;(document.querySelector('.skills-btn') as HTMLElement | null)?.focus()
    }
    e.stopPropagation() // the review's own keys (A, D, J, ...) stay out of the popover
  })
  const refresh = btn(t('skills.refresh'), { class: 'link' }, () => void ask(true).then(() => host.render()))
  if (!s) {
    pop.append(h('p', { class: 'hint' }, t('skills.noSession')), h('div', { class: 'skills-foot' }, btn(t('agent.open'), { class: 'btn sm primary' }, () => void host.openAgent().then(() => ask()))))
    return pop
  }
  pop.append(h('div', { class: 'skills-head' }, h('b', {}, t('skills.button')), refresh))
  if (!list) {
    pop.append(failed && !asked.has(s.terminalId) ? h('p', { class: 'hint', role: 'alert' }, failed) : h('p', { class: 'hint', role: 'status' }, h('span', { class: 'spin', 'aria-hidden': 'true' }), ' ', t('skills.loading')))
    return pop
  }
  if (!list.length) pop.append(h('p', { class: 'hint' }, t('skills.empty')))
  const runBtn = btn('', { class: 'btn sm primary' }, () => void run()) as HTMLButtonElement
  const paint = () => {
    const n = list.filter((x) => picked.has(x.name)).length
    runBtn.textContent = t('skills.run', { n })
    runBtn.disabled = !n || busy || runActive(r)
    runBtn.title = runActive(r) ? t('skills.running') : ''
  }
  const ul = h('ul', { class: 'skills-list' })
  for (const sk of list) {
    const box = h('input', { type: 'checkbox', checked: picked.has(sk.name) }) as HTMLInputElement
    box.addEventListener('change', () => (box.checked ? picked.add(sk.name) : picked.delete(sk.name), paint()))
    ul.append(h('li', {}, h('label', {}, box, h('span', { class: 'skills-name' }, sk.name), sk.description ? h('span', { class: 'skills-desc' }, sk.description) : null)))
  }
  paint()
  pop.append(ul, h('div', { class: 'skills-foot' }, runActive(r) ? h('span', { class: 'hint' }, t('skills.running')) : null, h('span', { class: 'spacer' }), runBtn))
  return pop
}

/** 리뷰 스킬 ▾, next to 에이전트 열기. */
function button(): HTMLElement | null {
  const r = host.review()
  if (!r) return null
  const b = btn([t('skills.button'), ' ▾'], { class: 'btn skills-btn', 'aria-haspopup': 'dialog', 'aria-expanded': String(open), title: t('skills.title') }, () => {
    open = !open
    if (open) {
      void ask()
      requestAnimationFrame(() => (document.querySelector('.skills-pop input, .skills-pop button') as HTMLElement | null)?.focus())
    }
    host.render()
  })
  return h('span', { class: 'skills-wrap' }, b, open ? popover(r) : null)
}

const ICON: Record<SkillStatus, string> = { queued: '·', running: '', done: '✓', failed: '!', cancelled: '–' }
/** The run's chips: a press shows only that skill's findings (again: all). Cancel drops what still waits. */
function chips(): HTMLElement | null {
  const r = host.review()
  if (!r) return null
  // The run's skills, then those whose tagged findings an earlier run left (still filterable).
  const items = [...(r.skillRun?.items ?? [])]
  for (const f of r.findings) if (f.skill && !items.some((x) => x.name === f.skill)) items.push({ name: f.skill, status: 'done' })
  if (!items.length) return null
  if (filter && !items.some((x) => x.name === filter)) filter = undefined
  const queued = runActive(r)
  return h(
    'span',
    { class: 'skill-chips', role: 'group', 'aria-label': t('skills.chipsAria') },
    ...items.map((x) =>
      btn(
        [x.status === 'running' ? h('span', { class: 'spin', 'aria-hidden': 'true' }) : h('span', { class: 'ic', 'aria-hidden': 'true' }, ICON[x.status]), x.name],
        { class: `skill-chip ${x.status}`, 'aria-pressed': String(filter === x.name), title: t('skills.chipTitle', { name: x.name, status: t(`skills.status.${x.status}`) }) },
        () => ((filter = filter === x.name ? undefined : x.name), host.render())
      )
    ),
    queued
      ? btn(t('skills.cancel'), { class: 'btn sm' }, () => {
          void orca.plugin.request('skills.cancel', whereOf(r)).catch((e: Error) => host.flash(textOf(e.message)))
        })
      : null
  )
}

/** The review the finding list shows: only the chosen skill's findings while a chip is pressed. */
function filtered(r: Review): Review {
  return filter ? { ...r, findings: r.findings.filter((f: Finding) => f.skill === filter) } : r
}
