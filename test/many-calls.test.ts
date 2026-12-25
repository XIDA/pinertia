// The calls for one ball stay quick when there are many.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World } from '../src/index.ts'
import { open } from './support.ts'

/** Balls that are far from each other. */
function table(count: number): World {
  const world = open([], undefined, count)
  for (let i = 0; i < count; i++) world.add({ at: [(i % 50) * 40, Math.floor(i / 50) * 40, 0] })
  return world
}

test('to place one of many balls, and to look at it then, builds no object for each of the others', () => {
  const world = table(200)
  const [ball] = world.balls
  const { freeze } = Object
  let frozen = 0
  Object.freeze = <T>(one: T): Readonly<T> => {
    frozen++
    return freeze(one)
  }
  try {
    for (let i = 1; i <= 10; i++) {
      world.place(ball!.id, { at: [i, 0, 0] })
      assert.equal(world.ball(ball!.id)!.x, i)
    }
  } finally {
    Object.freeze = freeze
  }
  assert.ok(frozen < 200, `${frozen} objects`)
  assert.equal(world.ball(201), null)
})

test('a push finds its ball among 3000 about as fast as among 100', () => {
  // Only a comparison, because each computer has other times. The shortest one counts: other work only makes it longer.
  const timeOfPush = (count: number): number => {
    const world = table(count)
    const ids = world.balls.map(({ id }) => id)
    let shortest = Infinity
    for (let turn = 0; turn < 20; turn++) {
      const start = performance.now()
      for (let i = 0; i < 3000; i++) world.push(ids[i % count]!, [0, 0, 0])
      shortest = Math.min(shortest, performance.now() - start)
    }
    return shortest
  }
  const [few, many] = [timeOfPush(100), timeOfPush(3000)]
  assert.ok(many < 4 * few, `${many.toFixed(2)} ms and ${few.toFixed(2)} ms`)
})

test('an id belongs to its ball, also after others are gone, new, or loaded', () => {
  const world = table(4)
  const [first, second, third, fourth] = world.balls.map(({ id }) => id) as [number, number, number, number]
  const saved = world.save()
  world.remove(second)
  const fifth = world.add({ at: [500, 500, 0] })
  world.push(fifth, [1, 0, 0])
  assert.deepEqual(
    [first, third, fourth, fifth].map((id) => world.ball(id)!.vx),
    [0, 0, 0, 1],
  )
  assert.throws(() => world.push(second, [1, 0, 0]), { code: 'unknown-id' })
  world.load(saved)
  world.push(second, [2, 0, 0])
  assert.deepEqual(
    [first, second, third, fourth].map((id) => world.ball(id)!.vx),
    [0, 2, 0, 0],
  )
  assert.throws(() => world.push(fifth, [1, 0, 0]), { code: 'unknown-id' })
})
