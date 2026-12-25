// The solver must leave almost no garbage: a phone stops the game for a moment to collect it.
// V8 makes an object of almost every fraction that is given to a function or comes back from it. See `flight` in flight.ts.
import assert from 'node:assert/strict'
import { Session } from 'node:inspector/promises'
import test from 'node:test'
import type { HeapProfiler } from 'node:inspector'
import { play, small } from './small-game.ts'
import { R } from './support.ts'
import { createWorld, STEPS_PER_SECOND } from '../src/index.ts'

/** For 4 balls, with some moments in which a flipper presses on them. */
const MOST_BYTES = 4_700
/** The same for the whole engine, with the sensors and the game's answers. */
const MOST_IN_ALL = 7_700
/**
 * V8 sometimes builds the game's answer (`decide` in running-world.ts) into this function, and then counts the garbage of both here. That depends
 * on how busy the computer is.
 */
const NOT_COUNTED = 'askGame'
/** 40 seconds of play, in steps. */
const WARM_UP = 40 * STEPS_PER_SECOND
/**
 * How often a ball lies on a flipper is chance, and it makes most of the garbage: one play of 40 seconds leaves from 4,400 to 12,000 bytes in each
 * step, whatever the solver does. So the test counts many plays that begin a little differently, 10 seconds of each. 24 plays were too few: a repair
 * that leaves no more garbage in 432 plays left 5% more in those.
 */
const PLAYS = 72
const STEPS = 10 * STEPS_PER_SECOND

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
  for (let i = 0; i < PLAYS; i++) {
    const other = small()
    other.place(1, { at: [-200, 650, R], velocity: [0.8 + i * 0.01, 0.4, 0] })
    play(other, 0, STEPS, () => {})
  }
  const { profile } = await session.post('HeapProfiler.stopSampling')
  session.disconnect()
  const isSolver = ({ url, functionName }: Frame): boolean => url.includes('/src/solver/') && functionName !== NOT_COUNTED
  const bytes = bytesOf(profile.head, isSolver) / (PLAYS * STEPS)
  const all = bytesOf(profile.head, ({ url }) => url.includes('/src/')) / (PLAYS * STEPS)
  assert.ok(bytes > 1000, 'the profile must see the solver')
  assert.ok(
    bytes < MOST_BYTES,
    `${bytes.toFixed(0)} bytes in each step.\nFix: give a shared object to the function, not many numbers.`,
  )
  assert.ok(all < MOST_IN_ALL, `${all.toFixed(0)} bytes in each step.\nFix: make objects only for what the game hears of.`)
})

test('a game that goes through the lists of the world leaves almost no garbage', async () => {
  const world = createWorld()
  for (const x of [0, 50, 100, 150]) world.add({ at: [x, 0, R] })
  let sum = 0
  function lookAround(times: number): void {
    for (let i = 0; i < times; i++) {
      for (const { x } of world.balls) sum += x
      for (const { ball } of world.freed) sum += ball
      for (const { ball } of world.ballHits) sum += ball
    }
  }
  const looks = 200_000
  world.step()
  lookAround(looks)
  const session = new Session()
  session.connect()
  await session.post('HeapProfiler.startSampling', {
    samplingInterval: 1024,
    includeObjectsCollectedByMajorGC: true,
    includeObjectsCollectedByMinorGC: true,
  })
  lookAround(looks)
  const { profile } = await session.post('HeapProfiler.stopSampling')
  session.disconnect()
  assert.ok(sum > 0)
  const bytes = bytesOf(profile.head, ({ functionName }) => functionName === lookAround.name) / looks
  assert.ok(bytes < 20, `${bytes.toFixed(0)} bytes for each look.\nFix: do not freeze a list that a game goes through.`)
})
