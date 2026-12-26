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
import { createWorld, STEPS_PER_SECOND, type World, type World2D } from '../src/index.ts'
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

/** All that these functions leave, with what they call. */
function bytesUnder(node: HeapProfiler.SamplingHeapProfileNode, counts: (frame: Frame) => boolean): number {
  if (counts(node.callFrame)) return bytesOf(node, () => true)
  return node.children.reduce((sum, child) => sum + bytesUnder(child, counts), 0)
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
 * What `debugLines` leaves in a picture with four steps: what it notes after each step, and the look itself. The first number is for a picture without contacts,
 * the second one for each contact that it shows. Measured on Node 25, 22 times and also on a busy PC: 100 to 125 without contacts, and then 50 to 75 for each
 * ball that lies on something still, and 90 to 150 on a table where they also lie on what moves. All of the second one is what the engine leaves when it measures
 * how a ball lies, and it depends on which functions V8 builds into each other. Before the notes left out what is empty, a picture without contacts left 950.
 * Chosen for an older V8, where nobody has measured it.
 */
const [MOST_FOR_LINES, MOST_FOR_A_CONTACT] = IS_OLD_V8 ? [500, 300] : [250, 200]

/** 60 balls in a small box. They lie on the floor in rows and touch each other. */
function pile(): World {
  const corners = [[-200, -200], [200, -200], [200, 200], [-200, 200]] as const // prettier-ignore
  const world = createWorld({ gravity: [0, -3, -9.3] })
  const more = { bounce: 0.2, grip: 0.4 }
  world.put({ id: 'floor', shapes: [{ is: 'floor', outline: corners, z: 0 }], ...more })
  world.put({ id: 'sides', shapes: [{ is: 'wall', path: [...corners, corners[0]], thick: 10, top: 60 }], ...more })
  for (let i = 0; i < 60; i++) world.add({ at: [-170 + (i % 11) * 29, -170 + Math.floor(i / 11) * 29, R] })
  return world
}

/** Draws a game in pictures of four steps. The function tells how many contacts so many pictures show. */
function drawing(world: World | World2D, asks: 'play' | 'world'): (pictures: number) => number {
  const drawn = new Play(world as World)
  let k = 0
  return (pictures) => {
    let contacts = 0
    for (let i = 0; i < pictures; i++) {
      drawn.go(4.001 / STEPS_PER_SECOND, (step) => {
        if (world.solids.length > 2) steer(world, k++)
        step()
      })
      const lines = debugLines(asks === 'play' ? drawn : world)
      for (let one = 0; one < lines.length; one++) if (lines[one]!.kind === 'contact') contacts++
    }
    return contacts
  }
}

test('in a whole picture, debugLines leaves only a few bytes, and some more for each contact', async (all) => {
  // They stay until the end, as the table of a page does. V8 forgets a function that it has built for a table that is gone.
  const scenes = [
    ['a `Play`', drawing(table90(false), 'play'), 1000],
    ['a world', drawing(table90(false), 'world'), 1000],
    ['a 2D `Play`', drawing(table90(true), 'play'), 1000],
    ['a 2D world', drawing(table90(true), 'world'), 1000],
    ['60 balls that touch', drawing(pile(), 'play'), 250],
  ] as const
  for (let i = 0; i < 2; i++) for (const [, draw, pictures] of scenes) draw(pictures)
  for (const [name, draw, pictures] of scenes)
    await all.test(name, async () => {
      let [bytes, contacts, most] = [Infinity, 0, 0]
      // On a busy PC, V8 sometimes builds a function again in the middle, and one in many measurements shows twice as much. What the code itself leaves is in each of them.
      for (let i = 0; i < 3 && bytes >= most; i++) {
        const session = new Session()
        session.connect()
        await session.post('HeapProfiler.startSampling', {
          samplingInterval: 512,
          includeObjectsCollectedByMajorGC: true,
          includeObjectsCollectedByMinorGC: true,
        })
        contacts = draw(pictures) / pictures
        most = MOST_FOR_LINES + MOST_FOR_A_CONTACT * contacts
        const { profile } = await session.post('HeapProfiler.stopSampling')
        session.disconnect()
        // Also what the engine leaves when `debugLines` asks it.
        bytes = Math.min(bytes, bytesUnder(profile.head, ({ url }) => url.endsWith('/src/debug.ts')) / pictures)
      }
      if (name.startsWith('60')) assert.ok(contacts > 100, `only ${contacts} contacts`)
      assert.ok(bytes > 10, 'the profile must see it')
      const told = `${bytes.toFixed(0)} bytes in a picture with ${contacts.toFixed(1)} contacts, and ${most.toFixed(0)} are allowed.`
      assert.ok(bytes < most, `${told}\nFix: give no fractions and no new lists to a function, and begin no loop over nothing.`)
    })
})
