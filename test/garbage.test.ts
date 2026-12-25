// The solver must leave almost no garbage: a phone stops the game for a moment to collect it.
// V8 makes an object of almost every fraction that is given to a function or comes back from it. See `flight` in flight.ts.
import assert from 'node:assert/strict'
import { Session } from 'node:inspector/promises'
import test from 'node:test'
import type { HeapProfiler } from 'node:inspector'
import { steer, table90 } from './debug-table.ts'
import { play, small } from './small-game.ts'
import { R } from './support.ts'
import { debugLines } from '../src/debug.ts'
import { createWorld, STEPS_PER_SECOND, type World } from '../src/index.ts'
import { Play } from '../src/play.ts'

/** An older V8 leaves other garbage for the same code, and on Node 24 how much is chance: from 3,680 to 4,450 bytes in the solver. */
const IS_OLD_V8 = Number(process.versions.node.split('.')[0]) < 25
/** For 4 balls, with some moments in which a flipper presses on them. Measured: up to 3,570 on Node 22, 4,450 on Node 24, and 4,230 on Node 25 and 26. */
const MOST_BYTES = IS_OLD_V8 ? 4_700 : 4_400
/** The same for the whole engine, with the sensors and the game's answers. Measured: up to 6,050, 7,080, and 6,770. */
const MOST_IN_ALL = IS_OLD_V8 ? 7_400 : 7_000
/**
 * For a look at three lists, after other games have run. Measured: 0 on Node 26. Node 22 and 24 build the function that makes the list of the balls
 * into the loop of the game, and then one iterator of 48 bytes is left. The new list itself leaves much more, so a game does not notice it. With
 * frozen lists, it is 48 on Node 26 and 88 on the others.
 */
const MOST_FOR_A_LOOK = IS_OLD_V8 ? 60 : 20
/**
 * V8 sometimes builds the game's answer (`decide` in running-world.ts) into this function, and then counts the garbage of both here. That depends
 * on how busy the computer is.
 */
const NOT_COUNTED = 'askGame'
/**
 * How often a ball lies on a flipper is chance, and it makes most of the garbage: one play of 40 seconds leaves from 4,400 to 12,000 bytes in each
 * step, whatever the solver does. So the test counts many plays that begin a little differently, 10 seconds of each. 24 plays were too few: a repair
 * that leaves no more garbage in 432 plays left 5% more in those.
 */
const PLAYS = 72
/** V8 leaves more garbage until it has built all functions, and how long that takes is chance. So these plays before are not counted. */
const WARM_UP = 150
const STEPS = 10 * STEPS_PER_SECOND

function playMany(plays: number): void {
  for (let i = 0; i < plays; i++) {
    const physics = small()
    physics.place(1, { at: [-200, 650, R], velocity: [0.8 + i * 0.01, 0.4, 0] })
    play(physics, 0, STEPS, () => {})
  }
}

type Frame = HeapProfiler.SamplingHeapProfileNode['callFrame']
function bytesOf(node: HeapProfiler.SamplingHeapProfileNode, counts: (frame: Frame) => boolean): number {
  const own = counts(node.callFrame) ? node.selfSize : 0
  return node.children.reduce((sum, child) => sum + bytesOf(child, counts), own)
}

test(`a step leaves less than ${MOST_BYTES} bytes in the solver, and ${MOST_IN_ALL} in the whole engine`, async () => {
  playMany(WARM_UP)
  const session = new Session()
  session.connect()
  await session.post('HeapProfiler.startSampling', {
    samplingInterval: 1024,
    includeObjectsCollectedByMajorGC: true,
    includeObjectsCollectedByMinorGC: true,
  })
  playMany(PLAYS)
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
  assert.ok(
    bytes < MOST_FOR_A_LOOK,
    `${bytes.toFixed(0)} bytes for each look.\nFix: do not freeze a list that a game goes through.`,
  )
})

/**
 * For one picture with `debugLines`, of 90 solids and 6 balls, middle of many moments. Measured: 620 in 3D and 250 in 2D, for a `Play` and for a world.
 * Almost all of it is what the engine leaves when it measures how a ball lies: about 80 for each contact. Chosen for an older V8, where nobody has measured it.
 */
const MOST_FOR_LINES = IS_OLD_V8 ? 1_500 : 1_000

for (const [name, is2D, asks] of [
  ['a `Play`', false, 'play'],
  ['a world', false, 'world'],
  ['a 2D `Play`', true, 'play'],
  ['a 2D world', true, 'world'],
] as const)
  test(`debugLines leaves less than ${MOST_FOR_LINES} bytes for ${name}`, async () => {
    const world = table90(is2D)
    const drawn = new Play(world as World)
    const from = asks === 'play' ? drawn : world
    let k = 0
    const goOn = (pictures: number, looks: number): void => {
      for (let i = 0; i < pictures; i++) {
        drawn.go(4.3 / STEPS_PER_SECOND, (step) => {
          steer(world, k++)
          step()
        })
        for (let look = 0; look < looks; look++) debugLines(from)
      }
    }
    // As the guide says: the first call comes before the game.
    debugLines(from)
    goOn(600, 5)
    const session = new Session()
    session.connect()
    let bytes = 0
    const [moments, looks] = [15, 1000]
    for (let i = 0; i < moments; i++) {
      goOn(17, 0)
      // Only the looks count, and not the steps between them.
      await session.post('HeapProfiler.startSampling', {
        samplingInterval: 1024,
        includeObjectsCollectedByMajorGC: true,
        includeObjectsCollectedByMinorGC: true,
      })
      for (let look = 0; look < looks; look++) debugLines(from)
      const { profile } = await session.post('HeapProfiler.stopSampling')
      bytes += bytesOf(profile.head, ({ url }) => url.includes('/src/')) / (moments * looks)
    }
    session.disconnect()
    assert.ok(debugLines(from).length > 100, 'there is much to see')
    // A flat table has almost no contacts, and then nothing is left.
    if (!is2D) assert.ok(bytes > 100, 'the profile must see it')
    assert.ok(bytes < MOST_FOR_LINES, `${bytes.toFixed(0)} bytes.\nFix: give no fractions and no new lists to a function.`)
  })
