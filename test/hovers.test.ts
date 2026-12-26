// A game holds a ball with a `push` in each step: in the air, beside a wall, under a ceiling, or on a steep slope. The ball stays there, because the
// engine calms only a ball that swings on something.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld, slope, type Solid, type World, type XYZ } from '../src/index.ts'
import { floor, R, solid, STEP, wall } from './support.ts'

/** Gravity takes this in a step, in m/s. */
const PULL = 9.81 * STEP
/** Half of a push comes too early, so the ball starts with that much less. Then it is at the same place after each step. */
const EVEN: XYZ = [0, 0, -PULL / 2]

function open(...solids: readonly Solid[]): World {
  const world = createWorld()
  world.gravity = [0, 0, -9.81]
  for (const one of solids) world.put(one)
  return world
}

/** How far from its start is the ball at most, in mm, in four seconds with this push before each step? */
function strays(world: World, at: XYZ, velocity: XYZ, push: (velocity: XYZ) => XYZ): number {
  const id = world.add({ at, velocity })
  let most = 0
  for (let step = 0; step < 960; step++) {
    const { vx, vy, vz } = world.ball(id)!
    world.push(id, push([vx, vy, vz]))
    world.step()
    const { x, y, z } = world.ball(id)!
    most = Math.max(most, Math.hypot(x - at[0], y - at[1], z - at[2]))
  }
  return most
}

test('a ball that a push holds in the air does not sink', () => {
  assert.ok(strays(open(), [0, 0, 100], EVEN, () => [0, 0, PULL]) < 0.001)
  const beside = solid('beside', wall([[-50, 0], [50, 0]], 5, 0, 200)) // prettier-ignore
  assert.ok(strays(open(beside), [0, 5 + R, 100], EVEN, () => [0, -0.002, PULL]) < 0.001, 'beside a wall')
  // A game that wants the ball to stay there takes away most of each other speed.
  const strong = strays(open(), [0, 0, 100], [0, 0, 0.02], ([, , vz]) => [0, 0, PULL - 0.9 * (vz + PULL / 2)])
  assert.ok(strong < 0.25, `with a strong brake, it went ${strong} mm`)
})

test('a ball that a push presses against a ceiling does not fall', () => {
  const ceiling = solid('ceiling', wall([[-50, 0], [50, 0]], 50, 150, 170)) // prettier-ignore
  assert.ok(strays(open(ceiling), [0, 0, 150 - R - 0.001], [0, 0, 0], () => [0, 0, 1.05 * PULL]) < 0.01)
})

test('a ball that a push holds on a steep slope does not roll down', () => {
  const world = createWorld()
  world.gravity = slope(30)
  world.put({ ...floor(), grip: 0 })
  const pull = -world.gravity[1] * STEP
  assert.ok(strays(world, [0, 0, R], [0, -pull / 2, 0], () => [0, pull, 0]) < 0.001)
})

test('a ball that swings in a narrow hollow still comes to rest', () => {
  // The brake is for this one: without it, this swing goes on with 0.026 m/s.
  const world = createWorld()
  world.gravity = [0, -9.81, 0]
  world.put(solid('hollow', { is: 'arc', at: [0, 0], radius: 30, start: 180, sweep: 180, thick: 4, bottom: -20, top: 40 }, { grip: 0 })) // prettier-ignore
  const id = world.add({ at: [1, -Math.sqrt((28 - R - 0.01) ** 2 - 1) + 0.001, R] })
  for (let step = 0; step < 960; step++) world.step()
  const { vx, vy } = world.ball(id)!
  assert.ok(Math.hypot(vx, vy) < 1e-4, `it goes on with ${Math.hypot(vx, vy)} m/s`)
})
