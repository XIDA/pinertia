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
 * 4,110 and 6,830 on Node 22, 3,315 and 5,910 on 24, 3,200 and 5,780 on 25, 3,140 and 5,730 on 26. Two counts of the same code are less than 1.5% apart, and one
 * more object with two numbers in each step is 72 bytes. Before the hops of a ball along a curve, Node 22 left 3,560 and 6,110, because it built the solver in
 * another way, and the others left 45 to 105 bytes more than now.
 */
const MOST_BYTES = { 22: [4_150, 6_890], 24: [3_350, 5_970], 25: [3_235, 5_840], 26: [3_175, 5_790] } as const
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
function countedBy(file: string): unknown {
  const words = ['--no-warnings', '--single-threaded', '--no-maglev', join(import.meta.dirname, file)]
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
 * What `debugLines` leaves in a picture with four steps: what it notes after each step, and the look itself. The first number is for a picture without contacts,
 * the second one for each contact that it shows. Measured on Node 22 to 26: 260 to 315 for 2 contacts, 1,780 to 2,060
 * for 14, and 6,900 to 9,510 for 120.
 */
const [MOST_FOR_LINES, MOST_FOR_A_CONTACT] = [250, 150]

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
