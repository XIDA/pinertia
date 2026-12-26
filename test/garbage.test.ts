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
 * sensors and the game's answers. Each V8 leaves other garbage for the same code. Measured: 3,560 and 6,110 on Node 22, 3,390 and 5,970 on 24, 3,245
 * and 5,810 on 25 and 26. Two counts of the same code are less than 0.5% apart, and one more object with two numbers in each step is 72 bytes.
 */
const MOST_BYTES = { 22: [3_600, 6_180], 24: [3_430, 6_030], 25: [3_285, 5_870], 26: [3_285, 5_870] } as const
const MAJOR = Number(process.versions.node.split('.')[0])
/**
 * For a look at three lists, after other games have run. Measured: 0 on Node 26. Node 22 and 24 build the function that makes the list of the balls
 * into the loop of the game, and then one iterator of 48 bytes is left. The new list itself leaves much more, so a game does not notice it. With
 * frozen lists, it is 48 on Node 26 and 88 on the others.
 */
const MOST_FOR_A_LOOK = MAJOR < 25 ? 60 : 20

test('a step leaves almost no garbage', () => {
  assert.ok(MAJOR in MOST_BYTES, `Fix: count on Node ${MAJOR}, and add it to MOST_BYTES.`)
  const [mostInSolver, mostInAll] = MOST_BYTES[MAJOR as keyof typeof MOST_BYTES]
  // V8 builds a function twice, first quickly and then well, and it does so beside the game. The quick one leaves more garbage, and whether it stays
  // depends on small things: the load and the memory of the computer, even the name of the folder. The count of the same code jumps by 5% then. So
  // here V8 has no quick one (`maglev`) and does nothing beside the game.
  const words = ['--no-warnings', '--single-threaded', '--no-maglev', join(import.meta.dirname, 'garbage.ts')]
  const [solver, all] = JSON.parse(execFileSync(process.execPath, words, { encoding: 'utf8' })) as [number, number]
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
