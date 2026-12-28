// Holds the search's thread (src/symbols-thread.mjs) in a process of its own. Node ends a thread at its heap limit by asking it
// to stop, with 16 MB to spare; one that needs more before it hears that takes its whole process along, and that must not be
// Verdict's worker. A thread here too: this side stays free to end when Verdict is gone, whatever TypeScript is busy with.
import { Worker } from 'node:worker_threads'

/** Past it the search ends. It starts over by itself well below (ROOMS in src/symbols-thread.mjs). What is not heap comes on top:
 *  filled to the end, the larger one takes 1.9 to 2 GB in all. */
const HEAP_MB = process.argv[2] === 'large' ? 1792 : 768
const thread = new Worker(new URL('./symbols-thread.mjs', import.meta.url), { workerData: { verdictSymbols: true }, execArgv: [], env: {}, resourceLimits: { maxOldGenerationSizeMb: HEAP_MB } })
// An error of the thread is not caught: it ends this process.
thread.on('message', (m) => process.send(m))
process.on('message', (m) => thread.postMessage(m))
process.on('disconnect', () => process.kill(process.pid, 'SIGKILL'))
if (!process.connected) process.kill(process.pid, 'SIGKILL') // gone before this listened
