// The judge and the own values of a ball: its own gravity is a reason to turn, and balls that go through each other may be in each other.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World } from '../src/index.ts'
import type { PlayingWorld } from '../src/testing.ts'
import { flipper, floor, open, R, SLOPE, state, STEP } from './support.ts'
import { Watch, watchFor } from '../src/testing/watch.ts'

const solids = [floor(), flipper('bat', 0, 0, 1)]

/** Two balls that fly toward each other, far from everything. */
function pair(ignores: string[]): World {
  const physics = open([floor()], [0, 0, 0], 2)
  physics.add({ at: [-60, 0, 100], velocity: [1, 0, 0], ignores })
  physics.add({ at: [60, 0, 100], velocity: [-1, 0, 0], tag: 'ghost' })
  return physics
}

test('the own gravity of a ball is a reason to turn, also if it is stronger than that of the world', () => {
  for (const share of [0.03, 0.17, 0.5, 0.9]) {
    const physics = open(solids, SLOPE)
    physics.add({ ...state([300, 600, R + 5], [-0.6, 0.5, 0]), gravity: [0, 20, 0] })
    physics.power('bat', true, share * STEP)
    assert.equal(new Watch(physics, solids).step(), undefined)
  }
})

test('a ball with weak own gravity that turns as if it had that of the world is a fault', () => {
  const physics = open(solids, SLOPE)
  physics.add({ ...state([300, 600, R + 5], [-0.6, 0.5, 0]), gravity: [0, 0, 0] })
  physics.power('bat', true, 0.03 * STEP)
  let asked = 0
  // The judge asks first, and hears nothing. The solver gets the push.
  physics.force = () => (asked++ ? SLOPE : null)
  assert.match(new Watch(physics, solids).step()!, /ball 1 turned at .*, where nothing is/)
})

test('balls that ignore each other may go through each other', () => {
  const physics = pair(['ghost'])
  assert.equal(watchFor(new Watch(physics, [floor()]), 0.2), undefined)
  const [one, two] = physics.balls
  assert.ok(one!.x > two!.x, 'they did')
})

test('balls that ignore each other no longer, but are still in each other, may go on until they are apart', () => {
  const physics = pair(['ghost'])
  const watch = new Watch(physics, [floor()])
  assert.equal(watchFor(watch, 0.055), undefined)
  physics.change(1, { ignores: [] })
  assert.equal(watchFor(watch, 0.1), undefined)
})

/** A broken world: its two balls go through each other, and it does not say so. */
const lies = (physics: World, isSilent: () => boolean): PlayingWorld =>
  new Proxy(physics as PlayingWorld, {
    get(world, name) {
      if (name === 'balls' && isSilent()) return world.balls.map((ball) => ({ ...ball, ignores: [] }))
      const value: unknown = Reflect.get(world, name, world)
      return typeof value === 'function' ? value.bind(world) : value
    },
  })

test('balls that go through each other for no reason are a fault, also after they ignored each other before', () => {
  assert.match(
    watchFor(
      new Watch(
        lies(pair(['ghost']), () => true),
        [floor()],
      ),
      0.2,
    )!,
    /ball 2 is .* mm inside of ball 1/,
  )
  let step = 0
  const watch = new Watch(lies(pair(['ghost']), () => step > 3), [floor()]) // prettier-ignore
  assert.match(
    watchFor(watch, 0.2, (now) => (step = now))!,
    /ball 2 is .* mm inside of ball 1/,
  )
})
