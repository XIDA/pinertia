// A game may bring a solid with many pieces while it runs, so `put` must not take long.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld, type Solid } from '../src/index.ts'
import { box, pushed } from './pushed-shapes.ts'
import { solid } from './support.ts'

const road = (points: number): Solid =>
  solid('road', { is: 'road', path: Array.from({ length: points }, (_, i) => [300 * Math.sin(i / 20), 15 * i, 400] as const), width: 45, side: 20 }) // prettier-ignore

/** Milliseconds of `put`. The shortest of some times counts: other work of the computer only makes it longer. */
function timeToPut(one: Solid): number {
  let shortest = Infinity
  for (let i = 0; i < 3; i++) {
    const physics = createWorld()
    const start = performance.now()
    physics.put(one)
    shortest = Math.min(shortest, performance.now() - start)
  }
  return shortest
}

test('a road with 16 times the points takes no more than 25 times as long to put', () => {
  // Only a comparison, because each computer has other times.
  const [short, long] = [timeToPut(road(150)), timeToPut(road(2400))]
  assert.ok(long < 25 * short, `${long.toFixed(1)} ms and ${short.toFixed(1)} ms`)
})

/** How many roots `put` takes. That says how much it works, and it is the same each time. */
function rootsOfPut(one: Solid, before: readonly Solid[]): number {
  const physics = createWorld()
  for (const other of before) physics.put(other)
  const { sqrt } = Math
  let roots = 0
  Math.sqrt = (x) => {
    roots++
    return sqrt(x)
  }
  try {
    physics.put(one)
  } finally {
    Math.sqrt = sqrt
  }
  return roots
}

test('beside a pushed solid, the pieces of a road are built only once, too', () => {
  const crate = pushed('crate', [5000, 5000], box(-5, -5, 5, 5), { within: box(4900, 4900, 5100, 5100) })
  const [alone, together] = [rootsOfPut(road(100), []), rootsOfPut(road(100), [crate])]
  assert.ok(alone > 1000, 'the roots were counted')
  assert.ok(together < 1.1 * alone, `${together} roots and ${alone}`)
})
