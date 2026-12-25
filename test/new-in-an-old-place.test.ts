// The solver keeps a place for each ball, and a new ball gets the place of one that was taken away. It must get nothing else from it.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { emptyPlace } from '../src/solver/places.ts'
import type { World } from '../src/index.ts'
import { RunningWorld } from '../src/world/running-world.ts'
import { floor, open, R, run, SLOPE, solid, state, wall } from './support.ts'

const copyOf = (world: World): World => {
  const copy = open(world.solids)
  copy.load(JSON.parse(JSON.stringify(world.save())))
  return copy
}

test('a new ball does not feel the force that pulled the one before it', () => {
  for (const steps of [0, 1, 5]) {
    const world = open()
    const first = world.add(state([0, 0, 0]))
    world.force = () => [240, 0, 0]
    world.step()
    world.remove(first)
    world.force = null
    run(world, steps)
    const loaded = copyOf(world)
    for (const one of [world, loaded]) {
      one.add(state([0, 0, 0]))
      one.step()
      const { x, vx } = one.balls[0]!
      assert.deepEqual([x, vx], [0, 0], `${steps} steps without a ball`)
    }
  }
})

test('nothing of a ball stays in its place, whatever happened to it', () => {
  const door = solid('door', wall([[-60, 0], [60, 0]]), { motion: { is: 'slide', along: [0, 1, 0] } }) // prettier-ignore
  const ghost = solid('ghost', wall([[-60, 80], [60, 80]]), { decide: () => 'pass' }) // prettier-ignore
  const world = open([floor(), door, ghost, solid('wall', wall([[-60, 100], [60, 100]]))], SLOPE, 2) // prettier-ignore
  if (!(world instanceof RunningWorld)) throw new Error('This is no world of this engine.')
  world.force = () => [0, 2, -3]
  const [id, other] = [world.add({ ...state([0, 30, R]), gravity: [0, -2, -9], bounce: 0.5, ignores: ['b'] }), world.add({ ...state([200, 30, R]), tag: 'b' })] // prettier-ignore
  run(world, 150, () => world.aim('door', world.moved('door') + 0.5))
  const { balls } = world['solver']
  assert.ok(balls[0]!.squeezedBy >= 0 || balls[0]!.held, 'it is squeezed')
  assert.ok(balls[0]!.passing.length > 0 && balls[1]!.through.length > 0)
  world.remove(id)
  assert.deepEqual(balls[0], emptyPlace())
  assert.deepEqual([balls[1]!.through, world.balls.map((ball) => ball.id)], [[], [other]])
})
