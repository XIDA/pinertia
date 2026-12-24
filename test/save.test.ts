// A saved game goes on with the same bits in a new table.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World } from '../src/index.ts'
import { play, small } from './small-game.ts'
import { post, R, solid, state } from './support.ts'

/** One line for each step, with everything that a game can see. */
function linesOf(physics: World, from: number, to: number): string[] {
  const lines: string[] = []
  play(physics, from, to, () => lines.push(JSON.stringify([physics.balls, physics.hits])))
  return lines
}

test('a game saved at step 5,000 goes on with the same bits, also through JSON', () => {
  const first = small()
  linesOf(first, 0, 5000)
  const saved = JSON.parse(JSON.stringify(first.save()))
  const goesOn = linesOf(first, 5000, 7500)
  const second = small()
  second.load(saved)
  linesOf(second, 5000, 7500).forEach((line, i) => assert.equal(line, goesOn[i], `step ${5000 + i}`))
})

test('saving changes nothing, and a table with other solids refuses the game', () => {
  const [first, second] = [small(), small()]
  for (let k = 0; k < 300; k += 10) {
    first.save()
    assert.deepEqual(linesOf(first, k, k + 10), linesOf(second, k, k + 10))
  }
  second.put(solid('one more', post(0, 800)))
  assert.throws(() => second.load(first.save()), /other solids[\s\S]*Fix:/)
})

/** All lists and objects of a saved game. */
function insideOf(value: unknown): object[] {
  if (typeof value !== 'object' || value === null) return []
  return [value, ...Object.values(value).flatMap(insideOf)]
}

test('a saved game shares nothing with the running one', () => {
  const [first, second] = [small(), small()]
  linesOf(first, 0, 200)
  // Something in every list: a held and a named ball, a goal, and a press that waits for a later step.
  first.hold(first.balls[0]!.id, true)
  first.tag(first.balls[1]!.id, 'blue')
  first.aim('arm', first.moved('arm') + 1)
  first.power('left', true, 0.02)
  const saved = first.save()
  const before = new Set(insideOf(saved))
  assert.ok(!insideOf(first.save()).some((part) => before.has(part)), 'two saved games share a list or an object')

  // Frozen: whoever writes into it now gets an error.
  for (const part of before) Object.freeze(part)
  second.load(saved)
  for (const physics of [first, second]) {
    physics.tag(physics.balls[1]!.id, 'green')
    physics.power('right', true, 0.01)
    physics.remove(physics.balls[2]!.id)
    physics.add({ ...state([0, 800, R]), tag: 'new' })
    physics.hold(physics.balls[0]!.id, false)
  }
  assert.deepEqual(linesOf(second, 200, 500), linesOf(first, 200, 500))
})
