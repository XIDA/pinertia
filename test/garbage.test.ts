// The solver must leave almost no garbage: a phone stops the game for a moment to collect it.
// V8 makes an object of almost every fraction that is given to a function or comes back from it. See `flight` in flight.ts.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import test from 'node:test'
import { garbageOf } from './garbage.ts'
import { R } from './support.ts'
import { createWorld } from '../src/index.ts'

/**
 * The most bytes of a step for 4 balls, with some moments in which a flipper presses on them: in the solver, and in the whole engine with the
 * sensors and the game's answers. Each V8 leaves other garbage for the same code. Measured: 4,070 and 6,790 on Node 22, 4,310 and 6,900 on 24, 4,210
 * and 6,820 on 25, 4,090 and 6,740 on 26. The hops of a ball along a curve are up to 100 of them, and Node 22 also builds the solver in another way since
 * then: before, it left 3,570. Two counts of the same code are less than 0.5% apart, and one more object with two numbers in each step is
 * 72 bytes.
 */
const MOST_BYTES = { 22: [4_110, 6_860], 24: [4_350, 6_970], 25: [4_250, 6_890], 26: [4_130, 6_810] } as const
const MAJOR = Number(process.versions.node.split('.')[0])
/**
 * For a look at three lists, after other games have run. Measured: 0 on Node 26. Node 22 and 24 build the function that makes the list of the balls
 * into the loop of the game, and then one iterator of 48 bytes is left. The new list itself leaves much more, so a game does not notice it. With
 * frozen lists, it is 48 on Node 26 and 88 on the others.
 */
const MOST_FOR_A_LOOK = MAJOR < 25 ? 60 : 20

/** What this file prints in a process of its own. V8 takes its room for new objects by the memory of the computer, so this process always has the same. */
function countedBy(file: string, ...flags: string[]): unknown {
  const words = ['--no-warnings', '--max-old-space-size=300', ...flags, join(import.meta.dirname, file)]
  return JSON.parse(execFileSync(process.execPath, words, { encoding: 'utf8' }))
}

test('a step leaves almost no garbage', () => {
  assert.ok(MAJOR in MOST_BYTES, `Fix: count on Node ${MAJOR}, and add it to MOST_BYTES.`)
  const [mostInSolver, mostInAll] = MOST_BYTES[MAJOR as keyof typeof MOST_BYTES]
  // V8 normally builds functions beside the game. That changes how long the slow ones run, and the count of the same code jumps by 5%.
  const [solver, all] = countedBy('garbage.ts', '--single-threaded') as [number, number]
  assert.ok(solver > 1000, 'the profile must see the solver')
  assert.ok(
    solver < mostInSolver,
    `${solver.toFixed(0)} bytes in the solver in each step.\nFix: give a shared object to the function, not many numbers.`,
  )
  assert.ok(all < mostInAll, `${all.toFixed(0)} bytes in each step.\nFix: make objects only for what the game hears of.`)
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
  const bytesOf = await garbageOf(() => lookAround(looks))
  assert.ok(sum > 0)
  const bytes = bytesOf(({ functionName }) => functionName === lookAround.name) / looks
  assert.ok(
    bytes < MOST_FOR_A_LOOK,
    `${bytes.toFixed(0)} bytes for each look.\nFix: do not freeze a list that a game goes through.`,
  )
})

/**
 * What `debugLines` leaves in a picture with four steps: what it notes after each step, and the look itself. The first number is for a picture without contacts,
 * the second one for each contact that it shows. Measured on Node 22 to 26: 1,740 to 1,970 for 14 contacts, 260 to 330 for 2, and 6,900 to 7,310 for 120.
 * Here, V8 builds functions beside the game as in a page: with one thread, some calls stay slow, and the count is up to twice as high.
 */
const [MOST_FOR_LINES, MOST_FOR_A_CONTACT] = [250, 200]

test('in a whole picture, debugLines leaves only a few bytes, and some more for each contact', () => {
  const scenes = countedBy('garbage-of-lines.ts') as [name: string, bytes: number, contacts: number][]
  assert.equal(scenes.length, 5)
  for (const [name, bytes, contacts] of scenes) {
    if (name.startsWith('60')) assert.ok(contacts > 100, `only ${contacts} contacts`)
    assert.ok(bytes > 10, 'the profile must see it')
    const most = MOST_FOR_LINES + MOST_FOR_A_CONTACT * contacts
    const told = `${name}: ${bytes.toFixed(0)} bytes in a picture with ${contacts.toFixed(1)} contacts, and ${most.toFixed(0)} are allowed.`
    assert.ok(bytes < most, `${told}\nFix: give no fractions and no new lists to a function, and begin no loop over nothing.`)
  }
})
