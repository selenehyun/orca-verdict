// Drives a skill run that has user-only skills (typed: the model cannot invoke them). For each typed one
// that becomes running: wait until the session is idle, type /name as a person would, wait for the agent
// to work and finish (its status, polled), then ask it to import the report and call review_skill_done.
// Skills the agent can invoke itself keep the prompt flow; the driver only waits for them to change.
import { runningSkill, type SkillRun } from './skills'

export type DriverDeps = {
  /** The review's run as it is on disk now (undefined: the file is gone or unreadable). */
  run(): Promise<SkillRun | undefined>
  /** The session's agent state (working, blocked, waiting, done), undefined when it is gone. */
  state(): Promise<string | undefined>
  type(text: string): Promise<void>
  followUp(name: string): Promise<void>
  fail(name: string): Promise<void>
  sleep(ms: number): Promise<void>
  now(): number
}
export const DRIVE = { pollMs: 2000, startMs: 60_000, maxMs: 2 * 60 * 60_000 }
const IDLE = new Set(['done', 'waiting'])

export async function driveRun(d: DriverDeps, o = DRIVE): Promise<void> {
  const t0 = d.now()
  const running = async () => {
    const run = await d.run()
    return run && runningSkill({ skillRun: run })
  }
  /** Until `name` is no longer the running skill (done, failed, cancelled), or the run's time is up. */
  const until = async (name: string, also: () => Promise<boolean> = async () => false) => {
    for (;;) {
      if ((await running())?.name !== name || d.now() - t0 > o.maxMs) return false
      if (await also()) return true
      await d.sleep(o.pollMs)
    }
  }
  for (;;) {
    const item = await running()
    if (!item || d.now() - t0 > o.maxMs) return
    if (!item.typed) {
      await until(item.name)
      continue
    }
    // Typed into a working agent it would queue as text; it starts once the session is idle.
    if (!(await until(item.name, async () => IDLE.has((await d.state()) ?? '')))) continue
    await d.type(`/${item.name}`)
    const sent = d.now()
    let worked = false
    const finished = await until(item.name, async () => {
      const s = await d.state()
      if (s === 'working') worked = true
      else if (!worked && d.now() - sent > o.startMs) throw new Error('never started')
      return worked && IDLE.has(s ?? '')
    }).catch(async () => (await d.fail(item.name), false))
    if (!finished) continue
    await d.followUp(item.name)
    await until(item.name)
  }
}
