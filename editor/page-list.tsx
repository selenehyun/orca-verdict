/** @jsxImportSource ../vendor/react */
// What a page of an HTML preview did not get, by site, with the buttons that load it, and what it got from elsewhere. page.tsx does what they say.
import { t } from '../src/i18n'
import { btn, dropDown, h } from './github'
import { Chevron } from './header'
import { type Asked, KINDS } from './page-build'
import { Btn, BusyBtn, type ReactNode } from './ui'

/** What the person always allows in this repository: hosts, and versions of packages. */
export type Kept = { sites: string[]; versions: string[] }
type Actions = {
  /** Loads these. `always`: and their sites in every preview of this repository. `key`: the button that waits for it. */
  load(files: Asked[], key: string, always?: true): void
  /** Allows these no more. */
  takeBack(names: string[], name: string, key: string): void
  again(): void
}
type Props = Actions & { asked: Asked[]; kept: Kept; /** The button that was pressed, until it is done. */ busy?: string; /** What the person folded or opened, by its key. */ folds: Map<string, boolean>; redraw(): void }
type Group = { name: string; files: Asked[] }

const nameOf = (x: Asked) => [x.name, x.version].filter(Boolean).join(' ')
/** Those with one name together, in the order they came. */
function grouped(files: Asked[]): Group[] {
  const by = new Map<string, Asked[]>()
  for (const x of files) {
    // What a style sheet brings from its second site has no row of its own: both are let, and taken back, together.
    const name = [...by.keys()].find((y) => y.split(', ').includes(nameOf(x))) ?? nameOf(x)
    by.set(name, [...(by.get(name) ?? []), x])
  }
  return [...by].map(([name, files]) => ({ name, files }))
}
const kindsOf = (files: Asked[]) => KINDS.map((kind) => ({ kind, of: files.filter((x) => x.kind === kind) })).filter((x) => x.of.length)
const counts = (files: Asked[]) => kindsOf(files).map(({ kind, of }) => t(`page.kind.${kind}`, { n: of.length })).join(', ')
export const reason = (x: Asked) => t(`page.not.${x.not!}`, { why: x.why ?? '' })
/** The hosts a row names. */
export const hostsOf = (x: Asked) => x.version || !x.name ? [] : x.name.split(', ')

type Item = { text: string; about?: string; go(): void }
/** The open menu: its button closes it, also when Escape presses it (cards.ts bindKeys). */
let menu: HTMLElement | undefined
/** A button and, joined to it, the menu of other ways. */
function Load({ at, name, text, files, busy, items, load }: { at: string; /** What it loads, for one who only hears it. */ name: string; text: string; files: Asked[]; items: Item[] } & Pick<Props, 'busy' | 'load'>) {
  const main = <BusyBtn className="btn sm" busy={busy === at} disabled={!!busy} aria-label={name} data-anchor={at} data-stop="" onClick={() => load(files, at)}>{text}</BusyBtn>
  if (!items.length) return main
  const more = t('page.more', { name })
  return <span className="gh-merge-split">{main}<Btn className="btn sm gh-merge-toggle" data-anchor={`${at}:more`} aria-label={more} aria-haspopup="menu" aria-expanded={false} disabled={!!busy} onClick={({ currentTarget }) => {
    if (menu) return menu.hidePopover()
    menu = dropDown(currentTarget, more, items.map(({ text, about, go }) => btn(h('span', {}, text, about ? h('small', {}, about) : ''), { class: 'agent-picker-row page-way', role: 'menuitem', tabindex: '-1' }, () => {
      menu?.hidePopover()
      go()
    })), 0, () => { menu = undefined })
  }}><Chevron /></Btn></span>
}

export function PageList({ asked, kept, busy, folds, redraw, load, takeBack, again }: Props) {
  const out = asked.filter((x) => x.not), loaded = asked.filter((x) => x.name && !x.not)
  const waits = out.filter((x) => x.ask), never = out.filter((x) => !x.ask)
  const files = waits.filter((x) => !x.version), sites = grouped(files), packages = waits.filter((x) => x.version)
  const hosts = [...new Set(files.flatMap(hostsOf))]
  const got = grouped(loaded)
  const used = new Set(asked.flatMap((x) => [...hostsOf(x), `${x.name}@${x.version}`]))
  const others = [...kept.sites, ...kept.versions].filter((x) => !got.some(({ files: [one] }) => [...hostsOf(one!), `${one!.name}@${one!.version}`].includes(x)))
  const isOpen = (key: string, first: boolean) => folds.get(key) ?? first
  const fold = (key: string, open: boolean, body: ReactNode) => <Btn className="page-fold" aria-expanded={open} data-anchor={`page.fold:${key}`} onClick={() => (folds.set(key, !open), redraw())}><span>{body}</span></Btn>
  const what = (name: string, about: string) => <><b>{name.split('.').flatMap((x, i) => i ? ['.', <wbr key={i} />, x] : [x])}</b> <span className="page-about">{about}</span></>
  const allowed = (names: string[], name: string) => !!names.length && <><span className="gh-badge">{t('page.allowed')}</span>
    <Btn className="link" disabled={!!busy} aria-label={t('page.takeBackOf', { name })} data-anchor={`page.takeBack:${name}`} data-stop="" onClick={() => takeBack(names, name, `page.takeBack:${name}`)}>{t('page.takeBack')}</Btn></>
  const both = { busy, load }
  const outOpen = isOpen('out', !!waits.length), inOpen = isOpen('in', false), neverOpen = isOpen('never', !waits.length)
  const kinds = kindsOf(waits)

  return <>
    {!!out.length && <div className="page-out">
      <div className="page-bar">
        {fold('out', outOpen, <b>{t('page.out', { n: out.length })}</b>)}
        {waits.length > 1 && <Load {...both} at="page.loadAll" text={t('page.all')} name={t('page.all')} files={waits} items={[
          ...(kinds.length > 1 ? kinds.map(({ kind, of }) => ({ text: t('page.load', { name: t(`page.kind.${kind}`, { n: of.length }) }), go: () => load(of, 'page.loadAll') })) : []),
          ...(files.length ? [{ text: t('page.allAlways'), about: t('page.allAlwaysHow', { n: hosts.length }), go: () => load(files, 'page.loadAll', true) }] : [])
        ]} />}
      </div>
      {outOpen && <>
        {!!files.length && <p className="page-about">{t('page.not.site')} {t('page.keep')}</p>}
        <ul>
          {sites.map(({ name, files }) => {
            const key = `site:${name}`, open = isOpen(key, false), start = hostsOf(files[0]!).length === 1 ? `https://${name}/` : 'https://'
            return <li key={key}>
              {fold(key, open, what(name, counts(files)))}
              <Load {...both} at={`page.load:${name}`} text={t('page.loadIt')} name={t('page.load', { name })} files={files} items={[{ text: t('page.always'), about: t('page.alwaysHow', { site: name }), go: () => load(files, `page.load:${name}`, true) }]} />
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
          const [one] = files
          return <li key={name}>
            <span className="page-what">{what(name, counts(files))}</span>
            {allowed(one!.version ? kept.versions.filter((x) => x === `${one!.name}@${one!.version}`) : hostsOf(one!).filter((x) => kept.sites.includes(x)), name)}
          </li>
        })}
        {!!(loaded.length && others.length) && <li><b className="page-what">{t('page.others', { n: others.length })}</b></li>}
        {others.map((x) => <li key={x}><span className="page-what">{what(x, used.has(x) ? '' : t('page.unused'))}</span>{allowed([x], x)}</li>)}
      </ul>}
    </div>}
  </>
}
