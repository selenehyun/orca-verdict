// Drives a skill run that has user-only skills (typed: the model cannot invoke them). For each typed one
// that becomes running: wait until the session is idle, type /name as a person would, wait for the agent
// to work and finish (its status, polled), then ask it to import the report and call review_skill_done.
// Skills the agent can invoke itself keep the prompt flow; the driver only waits for them to change.
// Any step that cannot go on (the session is gone, it never starts, time is up, a host call fails) marks
// that skill failed, so the run never stays running with nobody driving it.
import { runningSkill, type SkillRun } from './skills'

export type DriverDeps = {
  /** The review's run as it is on disk now (undefined: the file is gone or unreadable). */
  run(): Promise<SkillRun | undefined>
  /** The session's agent state (working, blocked, waiting, done), undefined when it is gone. */
  state(session: string): Promise<string | undefined>
  type(session: string, text: string): Promise<void>
  followUp(session: string, name: string): Promise<void>
  /** Marks `name` failed (and starts the next one, as review_skill_done would). */
  fail(name: string, why: string): Promise<void>
  sleep(ms: number): Promise<void>
  now(): number
}
/** maxMs: per skill, from when it starts running. */
export const DRIVE = { pollMs: 2000, startMs: 60_000, maxMs: 2 * 60 * 60_000 }
const IDLE = new Set(['done', 'waiting'])

export async function driveRun(d: DriverDeps, o = DRIVE): Promise<void> {
  const running = async () => {
    const run = await d.run()
    const item = run && runningSkill({ skillRun: run })
    return item && run ? { ...item, session: run.session } : undefined
  }
  for (;;) {
    const item = await running()
    if (!item) return
    const t0 = d.now()
    /** Until `name` is no longer the running skill (true from `also` ends it early); throws when time is up. */
    const until = async (also: () => Promise<boolean> = async () => false) => {
      for (;;) {
        if ((await running())?.name !== item.name) return false
        if (await also()) return true
        if (d.now() - t0 > o.maxMs) throw new Error('timed out')
        await d.sleep(o.pollMs)
      }
    }
    const idle = async () => {
      const s = await d.state(item.session)
      if (s === undefined) throw new Error('the session is gone')
      return IDLE.has(s)
    }
    try {
      if (!item.typed) {
        await until()
        continue
      }
      // Typed into a working agent it would queue as text; it starts once the session is idle.
      if (!(await until(idle))) continue
      await d.type(item.session, `/${item.name}`)
      const sent = d.now()
      let worked = false
      const finished = await until(async () => {
        const s = await d.state(item.session)
        if (s === undefined) throw new Error('the session is gone')
        if (s === 'working') worked = true
        else if (!worked && d.now() - sent > o.startMs) throw new Error('it never started')
        return worked && IDLE.has(s)
      })
      if (!finished) continue
      await d.followUp(item.session, item.name)
      await until()
    } catch (e) {
      await d.fail(item.name, (e as Error).message)
    }
  }
}
