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
 * sensors and the game's answers. Each V8 leaves other garbage for the same code. Measured, and also in another folder with more memory:
 * 4,110 and 6,830 on Node 22, 3,435 and 6,025 on 24, 3,250 and 5,830 on 25, 3,180 and 5,760 on 26. Two counts of the same code are less than 1.5% apart, and one
 * more object with two numbers in each step is 72 bytes. Before the hops of a ball along a curve, Node 22 left 3,560 and 6,110, because it built the solver in
 * another way, and the others left 45 to 105 bytes more than now. Before the bounces in the middle of a pile, 24 to 26 left 35 to 120 bytes less. That is
 * the chance of these few games: with the bounces switched off, the same code leaves as little as before, and 433 bounces in 372 games cannot leave so much.
 * In 432 games it is 130 more, and in 432 others 40 less.
 */
const MOST_BYTES = { 22: [4_150, 6_890], 24: [3_470, 6_085], 25: [3_280, 5_890], 26: [3_210, 5_820] } as const
const MAJOR = Number(process.versions.node.split('.')[0])
/**
 * For a look at three lists, after other games have run. Measured: 0 on Node 26. Node 22 and 24 build the function that makes the list of the balls
 * into the loop of the game, and then one iterator of 48 bytes is left. The new list itself leaves much more, so a game does not notice it. With
 * frozen lists, it is 48 on Node 26 and 88 on the others.
 */
const MOST_FOR_A_LOOK = MAJOR < 25 ? 60 : 20

/**
 * What this file prints in a process of its own. V8 builds a function twice, first quickly and then well, and it does so beside the game. The quick one leaves
 * more garbage, and whether it stays depends on small things: the load and the memory of the computer, even the name of the folder. The count of the same code
 * jumps by 5% then. So here V8 has no quick one (`maglev`) and does nothing beside the game.
 */
function countedBy(file: string, ...more: string[]): unknown {
  const words = ['--no-warnings', '--single-threaded', '--no-maglev', ...more, join(import.meta.dirname, file)]
  return JSON.parse(execFileSync(process.execPath, words, { encoding: 'utf8' }))
}

test('a step leaves almost no garbage', () => {
  assert.ok(MAJOR in MOST_BYTES, `Fix: count on Node ${MAJOR}, and add it to MOST_BYTES.`)
  const [mostInSolver, mostInAll] = MOST_BYTES[MAJOR as keyof typeof MOST_BYTES]
  const [solver, all] = countedBy('garbage.ts') as [number, number]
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
 * The most bytes that `debugLines` leaves in a picture with four steps: what it notes after each step, and the look itself. Measured in 40 games of the
 * table, the same on Node 22 to 26: 1,140 to 1,300 with 6.3 contacts in a picture, 130 to 160 in 2D with 0.3, and 6,820 to 7,220 for the pile with 120. One
 * single game said nothing: it left 25% more when its balls happened to lie at the boat.
 */
const MOST_FOR_LINES = {
  'a `Play`': 1420,
  'a world': 1420,
  'a 2D `Play`': 190,
  'a 2D world': 190,
  '60 balls that touch': 7900,
} as const
/** V8 reads the fields of an object in a slow way once it has seen more than four forms of it, and whether a game shows it a fifth one is chance. */
const MANY_FORMS = '--max-valid-polymorphic-map-count=32'

test('in a whole picture, debugLines leaves only a few bytes, and some more for each contact', () => {
  const scenes = countedBy('garbage-of-lines.ts', MANY_FORMS) as [
    name: keyof typeof MOST_FOR_LINES,
    bytes: number,
    contacts: number,
  ][]
  assert.deepEqual(scenes.map(([name]) => name), Object.keys(MOST_FOR_LINES)) // prettier-ignore
  for (const [name, bytes, contacts] of scenes) {
    if (!name.includes('2D')) assert.ok(contacts > (name.startsWith('60') ? 100 : 5), `only ${contacts} contacts`)
    assert.ok(bytes > 10, 'the profile must see it')
    const told = `${name}: ${bytes.toFixed(0)} bytes in a picture with ${contacts.toFixed(1)} contacts, and ${MOST_FOR_LINES[name]} are allowed.`
    assert.ok(
      bytes < MOST_FOR_LINES[name],
      `${told}\nFix: give no fractions and no new lists to a function, and begin no loop over nothing.`,
    )
  }
})

test('debugLines leaves little garbage in a game with many forms of a frame, too', () => {
  // Measured: 1,130 to 1,620 for the table and 6,700 to 7,350 for the pile on Node 22 to 26. When each call read nine numbers of a frame, the pile left 24,000
  // to 24,700 on Node 22 and 15,400 to 16,300 on 24 and 25. On 26, it was as now, because its V8 has another way for such reads.
  for (const [name, bytes] of countedBy('garbage-of-lines.ts', '--max-valid-polymorphic-map-count=3') as [string, number][]) {
    const most = name.startsWith('60') ? 8_200 : 1_800
    assert.ok(bytes < most, `${name}: ${bytes.toFixed(0)} bytes, and ${most} are allowed.`)
  }
})
