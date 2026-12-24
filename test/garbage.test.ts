// The solver must leave almost no garbage: a phone stops the game for a moment to collect it.
// V8 makes an object of almost every fraction that is given to a function or comes back from it. See `flight` in flight.ts.
import assert from 'node:assert/strict'
import { Session } from 'node:inspector/promises'
import test from 'node:test'
import type { HeapProfiler } from 'node:inspector'
import { play, small } from './small-game.ts'
import { STEPS_PER_SECOND } from '../src/index.ts'

/** For 4 balls, with some moments in which a flipper presses on them. */
const MOST_BYTES = 10_500
/** The same for the whole engine, with the sensors and the game's answers. */
const MOST_IN_ALL = 18_500
/**
 * V8 sometimes builds the game's answer (`decide` in running-world.ts) into this function, and then counts the garbage of both here. That depends
 * on how busy the computer is.
 */
const NOT_COUNTED = 'askGame'
/** 40 seconds of play each, in steps. */
const WARM_UP = 40 * STEPS_PER_SECOND
const STEPS = 40 * STEPS_PER_SECOND

type Frame = HeapProfiler.SamplingHeapProfileNode['callFrame']
function bytesOf(node: HeapProfiler.SamplingHeapProfileNode, counts: (frame: Frame) => boolean): number {
  const own = counts(node.callFrame) ? node.selfSize : 0
  return node.children.reduce((sum, child) => sum + bytesOf(child, counts), own)
}

test(`a step leaves less than ${MOST_BYTES} bytes in the solver, and ${MOST_IN_ALL} in the whole engine`, async () => {
  const physics = small()
  play(physics, 0, WARM_UP, () => {})
  const session = new Session()
  session.connect()
  await session.post('HeapProfiler.startSampling', {
    samplingInterval: 1024,
    includeObjectsCollectedByMajorGC: true,
    includeObjectsCollectedByMinorGC: true,
  })
  play(physics, WARM_UP, WARM_UP + STEPS, () => {})
  const { profile } = await session.post('HeapProfiler.stopSampling')
  session.disconnect()
  physics.free()
  const isSolver = ({ url, functionName }: Frame): boolean => url.includes('/src/solver/') && functionName !== NOT_COUNTED
  const bytes = bytesOf(profile.head, isSolver) / STEPS
  const all = bytesOf(profile.head, ({ url }) => url.includes('/src/')) / STEPS
  assert.ok(bytes > 1000, 'the profile must see the solver')
  assert.ok(
    bytes < MOST_BYTES,
    `${bytes.toFixed(0)} bytes in each step.\nFix: give a shared object to the function, not many numbers.`,
  )
  assert.ok(all < MOST_IN_ALL, `${all.toFixed(0)} bytes in each step.\nFix: make objects only for what the game hears of.`)
})
