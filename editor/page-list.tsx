/** @jsxImportSource ../vendor/react */
// What a page of an HTML preview did not get, by site, with the buttons that load it, and what it got from elsewhere. page.tsx does what they say.
import { t } from '../src/i18n'
import type { PageAllowed } from '../src/protocol'
import { btn, dropDown, h } from './github'
import { FoldArrow, Icon } from './icons'
import { type Asked, KINDS } from './page-build'
import { Btn, BusyBtn, type ReactNode } from './ui'

type Actions = {
  /** Loads these. `always`: and their sites in every preview of this repository. `key`: the button that waits for it. */
  load(files: Asked[], key: string, always?: true): void
  /** Allows this host, or this version of a package, no more. */
  takeBack(name: string, key: string): void
  again(): void
}
type Props = Actions & { asked: Asked[]; kept: PageAllowed; /** The button that was pressed, until it is done. */ busy?: string; /** What the person folded or opened, by its key. */ folds: Map<string, boolean>; redraw(): void }
type Group = { name: string; files: Asked[] }

const nameOf = (x: Asked) => [x.name, x.version].filter(Boolean).join(' ')
/** Those with one name together, in the order they came. */
function grouped(files: Asked[]): Group[] {
  const by = new Map<string, Asked[]>()
  for (const x of files) {
    // What a style sheet brings from its second site has no row of its own.
    const name = [...by.keys()].find((y) => y.split(', ').includes(nameOf(x))) ?? nameOf(x)
    by.set(name, [...(by.get(name) ?? []), x])
  }
  return [...by].map(([name, files]) => ({ name, files }))
}
const kindsOf = (files: Asked[]) => KINDS.map((kind) => ({ kind, of: files.filter((x) => x.kinds?.includes(kind)) })).filter((x) => x.of.length)
const counts = (files: Asked[]) => kindsOf(files).map(({ kind, of }) => t(`page.kind.${kind}`, { n: of.length })).join(', ')
export const reason = (x: Asked) => t(`page.not.${x.not!}`, { why: x.why ?? '' })
/** The hosts a row names. */
export const hostsOf = (x: Asked) => x.version || !x.name ? [] : x.name.split(', ')
/** Whether all it needs is always allowed. */
export const isKept = (kept: PageAllowed, x: Asked) => x.version ? kept.versions.includes(`${x.name}@${x.version}`) : !!x.name && hostsOf(x).every((host) => kept.sites.includes(host))

type Item = { text: string; about?: string; go(): void }
/** The open menu: its button closes it, also when Escape presses it (cards.ts bindKeys). */
let menu: HTMLElement | undefined
/** A button and, joined to it, the menu of other ways. */
function Load({ at, name, text, files, busy, items, load }: { at: string; /** What it loads, for one who only hears it. */ name: string; text: string; files: Asked[]; items: Item[] } & Pick<Props, 'busy' | 'load'>) {
  const main = <BusyBtn className="btn sm" busy={busy === at} disabled={!!busy} aria-label={name} data-anchor={at} data-stop="" onClick={() => load(files, at)}>{text}</BusyBtn>
  if (!items.length) return main
  const more = t('page.more', { name })
  return <span className="btn-group">{main}<Btn className="btn sm icon" data-anchor={`${at}:more`} aria-label={more} aria-haspopup="menu" aria-expanded={false} disabled={!!busy} onClick={({ currentTarget }) => {
    if (menu) return menu.hidePopover()
    menu = h('div', {}, ...items.map(({ text, about, go }) => btn(h('span', {}, text, about ? h('small', {}, about) : ''), { class: 'page-way', role: 'menuitem', tabindex: '-1' }, () => { // own-control: a row of a menu, of two lines
      menu?.hidePopover()
      go()
    })))
    dropDown(currentTarget, more, menu, 0, () => { menu = undefined })
    // Where there is more room, and no higher than that. A long list scrolls.
    const { top, bottom } = currentTarget.getBoundingClientRect(), below = innerHeight - bottom - 14, isUp = menu.offsetHeight > below && top - 14 > below
    menu.style.maxHeight = `${isUp ? top - 14 : below}px`
    if (isUp) menu.style.top = `${top - 6 - menu.offsetHeight}px`
    // Tab goes on from the button, as if there were no menu.
    menu.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab') return
      e.stopImmediatePropagation()
      menu?.hidePopover()
      currentTarget.focus()
    }, { capture: true })
  }}><Icon name="down" size={14} /></Btn></span>
}

export function PageList({ asked, kept, busy, folds, redraw, load, takeBack, again }: Props) {
  const out = asked.filter((x) => x.not), loaded = asked.filter((x) => x.name && !x.not)
  const waits = out.filter((x) => x.ask), never = out.filter((x) => !x.ask)
  const files = waits.filter((x) => !x.version), sites = grouped(files), packages = waits.filter((x) => x.version)
  const hosts = [...new Set(files.flatMap(hostsOf))]
  const got = grouped(loaded)
  const namesOf = (x: Asked) => x.version ? [`${x.name}@${x.version}`] : hostsOf(x)
  const used = new Set(asked.flatMap(namesOf))
  const always = [...kept.sites, ...kept.versions]
  const others = always.filter((x) => !got.some(({ files }) => files.some((y) => namesOf(y).includes(x))))
  const isOpen = (key: string, first: boolean) => folds.get(key) ?? first
  const fold = (key: string, open: boolean, body: ReactNode) => <Btn /* own-control: a whole row that folds, with its text to read */ className="page-fold" aria-expanded={open} data-anchor={`page.fold:${key}`} onClick={() => (folds.set(key, !open), redraw())}><FoldArrow /><span>{body}</span></Btn>
  const what = (name: string, about: string) => <><b>{name.split('.').flatMap((x, i) => i ? ['.', <wbr key={i} />, x] : [x])}</b> <span className="page-about">{about}</span></>
  /** `named`: its host is in the row already. Each of several is taken back by itself. */
  const allowed = (name: string, named?: boolean) => <span key={name} className="page-kept">{!named && <span>{name}</span>}<span className="gh-badge">{t('page.allowed')}</span>
    <Btn className="link" disabled={!!busy} aria-label={t('page.takeBackOf', { name })} data-anchor={`page.takeBack:${name}`} data-stop="" onClick={() => takeBack(name, `page.takeBack:${name}`)}>{t('page.takeBack')}</Btn></span>
  const both = { busy, load }
  const outOpen = isOpen('out', !!waits.length), inOpen = isOpen('in', false), neverOpen = isOpen('never', !waits.length)
  const kinds = kindsOf(waits)

  return <>
    {!!out.length && <div className="page-out">
      <div className="page-bar">
        {fold('out', outOpen, <b>{t('page.out', { n: out.length })}</b>)}
        {waits.length > 1 && <Load {...both} at="page.loadAll" text={t('page.all')} name={t('page.all')} files={waits} items={[
          ...(kinds.length > 1 ? kinds.map(({ kind, of }) => ({ text: t('page.load', { name: t(`page.kind.${kind}`, { n: of.length }) }), go: () => load(of, 'page.loadAll') })) : []),
          ...(files.length && kept.repo ? [{ text: t('page.allAlways'), about: t('page.allAlwaysHow', { n: hosts.length }), go: () => load(files, 'page.loadAll', true) }] : [])
        ]} />}
      </div>
      {outOpen && <>
        {!!files.length && <p className="page-about">{t('page.not.site')} {t('page.keep')}</p>}
        <ul>
          {sites.map(({ name, files }) => {
            const key = `site:${name}`, open = isOpen(key, false), start = hostsOf(files[0]!).length === 1 ? `https://${name}/` : 'https://'
            return <li key={key}>
              {fold(key, open, what(name, counts(files)))}
              <Load {...both} at={`page.load:${name}`} text={t('page.loadIt')} name={t('page.load', { name })} files={files} items={kept.repo ? [{ text: t('page.always'), about: t('page.alwaysHow', { site: [...new Set(files.flatMap(hostsOf))].join(', ') }), go: () => load(files, `page.load:${name}`, true) }] : []} />
              {open && <ul>{files.map((x) => <li key={x.address}>
                <code>{x.address.startsWith(start) && x.address.length > start.length ? x.address.slice(start.length) : x.address}</code>
                {x.not !== 'site' && <span className="page-about">{reason(x)}</span>}
                <Btn className="link" disabled={!!busy} aria-label={t('page.load', { name: x.address })} aria-busy={busy === `page.file:${x.address}` || undefined} data-anchor={`page.file:${x.address}`} data-stop="" onClick={() => load([x], `page.file:${x.address}`)}>{t('page.loadIt')}</Btn>
              </li>)}</ul>}
            </li>
          })}
          {grouped(packages).map(({ name, files }) => <li key={name}>
            <span className="page-what">{what(name, `${counts(files)} · ${reason(files[0]!)}`)}</span>
            <Load {...both} at={`page.load:${name}`} text={t('page.loadIt')} name={t('page.load', { name })} files={files} items={[]} />
          </li>)}
          {!!never.length && <li>
            {fold('never', neverOpen, <b>{t('page.never', { n: never.length })}</b>)}
            {never.some((x) => x.not === 'offline') && <Btn className="btn sm" disabled={!!busy} onClick={again}>{t('gh.retry')}</Btn>}
            {neverOpen && <ul>{never.map((x) => <li key={x.address}><code>{x.address}</code><span className="page-about">{reason(x)}</span></li>)}</ul>}
          </li>}
        </ul>
      </>}
    </div>}
    {!!(loaded.length || others.length) && <div className="page-out page-in">
      <div className="page-bar">{fold('in', inOpen, <b>{loaded.length ? t('page.in', { n: loaded.length }) : t('page.others', { n: others.length })}</b>)}</div>
      {inOpen && <ul>
        {got.map(({ name, files }) => {
          const names = [...new Set(files.flatMap(namesOf))]
          return <li key={name}>
            <span className="page-what">{what(name, counts(files))}</span>
            {names.filter((x) => always.includes(x)).map((x) => allowed(x, names.length === 1))}
          </li>
        })}
        {!!(loaded.length && others.length) && <li><b className="page-what">{t('page.others', { n: others.length })}</b></li>}
        {others.map((x) => <li key={x}><span className="page-what">{what(x, used.has(x) ? '' : t('page.unused'))}</span>{allowed(x, true)}</li>)}
      </ul>}
    </div>}
  </>
}
