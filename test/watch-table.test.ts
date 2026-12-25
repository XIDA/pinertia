// The judge knows by itself what stands on the table now, also when the game puts, removes, or switches a solid.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World } from '../src/index.ts'
import { Watch, type WatchOptions } from '../src/testing.ts'
import { floor, open, R, solid, state, wall } from './support.ts'

const target = solid('target', wall([[-40, 0], [40, 0]])) // prettier-ignore
const LEVEL = [0, 0, -9.81] as const

/** A ball rolls to the place of the target. Says what the judge says until it stands still or came to the other side. */
function roll(world: World, options?: WatchOptions): string | undefined {
  world.add(state([0, 60, R], [0, -2, 0]))
  const watch = new Watch(world, options)
  for (let step = 0; step < 60; step++) {
    const fault = watch.step()
    if (fault) return fault
  }
  assert.ok(world.balls[0]!.y < -100, 'the ball went through its place')
  return undefined
}

test('a solid that is off or removed is in the way of no ball', () => {
  const off = open([floor(), target], LEVEL)
  off.switch('target', false)
  assert.equal(roll(off), undefined)
  const gone = open([floor(), target], LEVEL)
  gone.remove('target')
  assert.equal(roll(gone), undefined)
  // The proof that it looks: only the judge believes that the target stands there.
  const fault = roll(open([floor()], LEVEL), { solids: [floor(), target] })
  assert.match(fault ?? '', /ball 1 is .* mm inside of target/)
})

test('it sees a solid that comes back, or is put somewhere else: without it, the bounce would be a turn where nothing is', () => {
  const world = open([floor(), target], LEVEL)
  world.add(state([0, 60, R], [0, -1, 0]))
  const watch = new Watch(world)
  const roll = (steps: number): number => {
    world.place(1, state([0, 60, R], [0, -1, 0]))
    for (let i = 0; i < steps; i++) assert.equal(watch.step(), undefined, `step ${i}`)
    return world.balls[0]!.y
  }
  world.switch('target', false)
  assert.ok(roll(48) < -50)
  world.switch('target', true)
  assert.ok(roll(48) > 0)
  world.put(solid('target', wall([[-40, -100], [40, -100]]))) // prettier-ignore
  assert.ok(roll(48) < -50)
  assert.ok(roll(72) > -100 + R)
})

test('a list of solids is refused, because it reads them from the world', () => {
  const world = open([floor()], LEVEL)
  assert.throws(() => new Watch(world, world.solids as unknown as WatchOptions), /it got a list[^]*Fix:.*`new Watch\(world\)`/)
})
