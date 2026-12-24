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

/**
 * Asks `ahead` on some ways, and counts how often the engine calls Math: about 30 times for a normal way, and in each round of a search without end. So a
 * busy computer changes nothing, as it would with a limit of time. It is a process of its own for the case that a search without end calls no Math at all:
 * no test can stop that from inside.
 */
const COUNTED = `
  const { createWorld } = await import('${new URL('../src/index.ts', import.meta.url).href}')
  let calls = 0
  for (const name of Object.getOwnPropertyNames(Math)) {
    const plain = Math[name]
    if (typeof plain !== 'function') continue
    Math[name] = (...values) => {
      if (++calls > 10_000) throw new Error('a search without end')
      return plain(...values)
    }
  }
  const told = [
    [[30, 300, 20], [0, -1000, 0]],
    [[0, 300, 20], [0, -1e160, 0]],
    [[1e200, 300, 20], [0, -100, 0]],
    [[0, 300, 20], [, , -1]],
  ].map(([from, by]) => {
    calls = 0
    const world = createWorld({ maxBalls: 1 })
    const shapes = [{ is: 'wall', path: [[0, 0], [60, 0]], thick: 10, bottom: 0, top: 40 }]
    world.put({ id: 'gate', bounce: 0.5, grip: 0.2, shapes, motion: { is: 'turn', at: [0, 0, 0] } })
    const before = calls
    try {
      return [world.ahead(from, by, 13.5).solid, calls - before]
    } catch (error) {
      return [error.message, calls - before]
    }
  })
  console.log(JSON.stringify(told))`

test('a way or a place that is too long to count is an error, not a search without end', () => {
  const { stdout, stderr, error } = spawnSync(process.execPath, ['--input-type=module', '-e', COUNTED], {
    timeout: 60_000,
    encoding: 'utf8',
  })
  assert.equal(error, undefined, `no answer in a minute: ${stderr}`)
  const [normal, ...refused] = JSON.parse(stdout) as [string, number][]
  assert.equal(normal![0], 'gate')
  assert.ok(normal![1] > 10, 'it counts what the engine does')
  assert.equal(refused.length, 3)
  for (const [answer] of refused) assert.match(answer, /^ahead: .*\nFix:/)
})
