// Counts the bytes that a step leaves behind. garbage.test.ts runs it in a process of its own: node --single-threaded --max-old-space-size=300 test/garbage.ts
import { Session } from 'node:inspector/promises'
import type { HeapProfiler } from 'node:inspector'
import { play, small } from './small-game.ts'
import { R } from './support.ts'
import { STEPS_PER_SECOND } from '../src/index.ts'

/**
 * How often a ball lies on a flipper is chance, and it makes most of the garbage: one play of 40 seconds leaves from 4,400 to 12,000 bytes in each
 * step, whatever the solver does. So the test counts many plays that begin a little differently, 10 seconds of each. 24 plays were too few: a repair
 * that leaves no more garbage in 432 plays left 5% more in those.
 */
const PLAYS = 72
/** V8 leaves more garbage until it has built all functions. After 100 plays, a step still leaves up to 12% more, and after 200, up to 4%. */
const WARM_UP = 300
const STEPS = 10 * STEPS_PER_SECOND
/** V8 can build the game's answer (`decide` in running-world.ts) into this function, and then counts the garbage of both here. */
const NOT_COUNTED = 'askGame'

type Frame = HeapProfiler.SamplingHeapProfileNode['callFrame']
/** With `withCalled`, also what these functions call. */
export type BytesOf = (counts: (frame: Frame) => boolean, withCalled?: boolean) => number

/** All bytes that `work` leaves, for the functions that count. A second call in the same process counts up to a third more for the same work. */
export async function garbageOf(work: () => void): Promise<BytesOf> {
  const session = new Session()
  session.connect()
  await session.post('HeapProfiler.startSampling', {
    samplingInterval: 1024,
    includeObjectsCollectedByMajorGC: true,
    includeObjectsCollectedByMinorGC: true,
  })
  work()
  const { profile } = await session.post('HeapProfiler.stopSampling')
  session.disconnect()
  return (counts, withCalled = false) => {
    const bytesOf = (node: HeapProfiler.SamplingHeapProfileNode, isCalled: boolean): number => {
      const isCounted = isCalled || counts(node.callFrame)
      return node.children.reduce((sum, child) => sum + bytesOf(child, isCounted && withCalled), isCounted ? node.selfSize : 0)
    }
    return bytesOf(profile.head, false)
  }
}

function playMany(plays: number): void {
  for (let i = 0; i < plays; i++) {
    const physics = small()
    physics.place(1, { at: [-200, 650, R], velocity: [0.8 + (i % 150) * 0.01, 0.4, 0] })
    play(physics, 0, STEPS, () => {})
  }
}

if (process.argv[1] === import.meta.filename) {
  playMany(WARM_UP)
  const bytesOf = await garbageOf(() => playMany(PLAYS))
  const solver = bytesOf(({ url, functionName }) => url.includes('/src/solver/') && functionName !== NOT_COUNTED)
  const all = bytesOf(({ url }) => url.includes('/src/'))
  console.log(JSON.stringify([solver / PLAYS / STEPS, all / PLAYS / STEPS]))
}
