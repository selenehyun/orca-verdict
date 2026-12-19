// Waiting on agents without polling: `agent.status.changed` (contributes.events) wakes a wait at once.
// Each wait still has a slow timer, because an event can be missed: the worker restarts (a save, an
// update) and drops its subscription, Orca cannot tie every pane to a workspace (workspaceId null), and
// what some waits look for (a file an agent writes with an MCP tool) lands mid-turn with no status change.
import type { OrcaWorkerApi } from 'orca/worker'

type Status = { workspaceId: string | null; workspaceListId?: string; terminalId?: string; state: string }

/** An agent event in workspace `wsId` (Orca names it by either id) or in `terminalId`. */
export const inWorkspace = (wsId: string, terminalId?: string) => (e: Status) =>
  e.workspaceListId === wsId || e.workspaceId === wsId || (!!terminalId && e.terminalId === terminalId)

/** Subscribes now; `next(ms)` resolves on the first matching event since the last `next` (none is lost
 *  between a check and the wait), or after `ms`. `dispose()` ends the subscription and wakes a pending wait (and any later one). */
export function agentWaiter(orca: OrcaWorkerApi, match: (e: Status) => boolean) {
  let fired = false
  let closed = false
  let wake: (() => void) | undefined
  const sub = orca.events.on('agent.status.changed', (e) => {
    if (!match(e)) return
    fired = true
    wake?.()
  })
  return {
    next: (ms: number) =>
      new Promise<void>((ok) => {
        const done = () => {
          clearTimeout(timer)
          wake = undefined
          fired = false
          ok()
        }
        const timer = setTimeout(done, fired || closed ? 0 : ms)
        wake = done
      }),
    dispose: () => {
      if (closed) return
      closed = true
      sub.dispose()
      wake?.()
    }
  }
}

/** An agent's last words: the newest lines of its terminal with letters in them (the TUI's rules, boxes and
 *  prompt left out), for a message that says why it stopped. Empty when the terminal is gone. */
export async function tailOf(orca: OrcaWorkerApi, terminalId: string, n = 3, max = 280): Promise<string> {
  const r = await orca.host.call('terminal.read', { terminalId, maxLines: 80 }).catch(() => undefined)
  return (r?.lines ?? []).map((l) => l.replace(/[│┃║]/g, ' ').replace(/\s+/g, ' ').trim()).filter((l) => /\p{L}{3}/u.test(l)).slice(-n).join(' / ').slice(-max)
}
