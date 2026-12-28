// Test helper (not loaded by Orca), and the one place that says where a test that ends a process may run: on a machine GitHub made
// for the job and throws away after it. A mistake in such a test, or in what it tests, could end programs that are not ours.
import { userInfo } from 'node:os'

const E = process.env
// Variables can be copied to another computer, so the account counts too: the system's own answer, which HOME does not change.
const runner = () => {
  const { username, homedir } = userInfo()
  return username === 'runner' && homedir === (process.platform === 'darwin' ? '/Users/runner' : '/home/runner')
}
export const hosted = E.GITHUB_ACTIONS === 'true' && E.RUNNER_ENVIRONMENT === 'github-hosted' && runner()
// On another runner of GitHub Actions too: skipped there, the tests would run nowhere and the check would be green.
if ((E.JAIL_JOB || E.GITHUB_ACTIONS === 'true') && !hosted) throw new Error('These tests are only for a machine GitHub made for the job.')
/** Why such a test is skipped here, or false. */
export const elsewhere = !hosted && 'ends processes: only on a GitHub-hosted runner'
