// `ahead` is only a question. It changes nothing when `decide` asks it in the middle of a step, and it always comes to an end.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import test from 'node:test'
import type { World } from '../src/index.ts'
import { flipper, floor, open, R, SLOPE, solid, state, wall } from './support.ts'

/** A bat that asks at each hit what is ahead of the ball, or does not ask. */
function table(asks: boolean): World {
  const bat = flipper('bat', -40, 0, 1)
  const carried = solid('carried', wall([[-30, 200], [30, 200]], 6), { motion: { is: 'carried', at: [0, 0, 0] } }) // prettier-ignore
  const physics: World = open(
    [
      floor(),
      {
        ...bat,
        decide: (_, { id, x, y, z, radius }) => {
          if (asks) physics.ahead([x, y, z], [100, 300, 0], radius, id)
          return 'bounce'
        },
      },
      carried,
    ],
    SLOPE,
    2,
  )
  physics.add(state([0, 60, R]))
  return physics
}

// The solver keeps the lever of the hit in a shared object, and the search for the carried part writes there.
test('a question inside of `decide` changes nothing, not one bit', () => {
  const [asks, plain] = [table(true), table(false)]
  for (let step = 0; step < 240; step++) {
    for (const physics of [asks, plain]) {
      physics.power('bat', step % 90 > 45)
      physics.step()
    }
    assert.deepEqual([asks.balls, asks.hits], [plain.balls, plain.hits], `step ${step}`)
  }
})

test('a way or a place that is too long to count is an error, not a search without end', { timeout: 20_000 }, () => {
  // In a process of its own, because a search without end also stops the clock of a test.
  const file = new URL('../src/index.ts', import.meta.url).href
  for (const [from, by] of [
    ['[0, 300, 20]', '[0, -1e160, 0]'],
    ['[1e200, 300, 20]', '[0, -100, 0]'],
    ['[0, 300, 20]', '[, , -1]'],
  ]) {
    const code = `const { createWorld } = await import('${file}'); const p = createWorld({ maxBalls: 1 });
      p.put({ id: 'gate', bounce: 0.5, grip: 0.2, shapes: [{ is: 'wall', path: [[0, 0], [60, 0]], thick: 10, bottom: 0, top: 40 }], motion: { is: 'turn', at: [0, 0, 0] } });
      try { p.ahead(${from}, ${by}, 13.5); console.log('answer') } catch (error) { console.log(error.message) }`
    const { stdout, error } = spawnSync(process.execPath, ['--input-type=module', '-e', code], {
      timeout: 4000,
      encoding: 'utf8',
    })
    assert.equal(error, undefined, `from ${from} by ${by}: no answer in 4 s`)
    assert.match(stdout, /Fix:/, `from ${from} by ${by}`)
  }
})
