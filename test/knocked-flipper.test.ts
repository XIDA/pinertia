// Balls that push a resting flipper wake its motor in the same moment, also when the solver works out several contacts together.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World } from '../src/index.ts'
import type { SolverWorld } from '../src/solver/world.ts'
import { flipper, floor, open, post, R, solid, state, STEP, STILL } from './support.ts'

/** The state of the solver: from outside, nobody sees what happens inside of a step. */
const worldOf = (physics: World): SolverWorld => (physics as unknown as { solver: SolverWorld }).solver

test('a pile that knocks a resting flipper away has its motor against it at once', () => {
  // One ball touches the bat, a post, and a second ball. A third ball shoots at them.
  const [x, y] = [52.53828863910134, -49.32500951542678]
  const beside = post(x + (R + 5) * Math.cos(-2.283781390725159), y + (R + 5) * Math.sin(-2.283781390725159))
  const solids = [floor(), { ...flipper('bat', 0, 0, 1), bounce: 0.3 }, solid('post', beside, { bounce: 0.3 })]
  const physics = open(solids, STILL, 3)
  physics.add(state([x, y, R]))
  physics.add(state([77.21529528008018, -60.2815300963907, R]))
  physics.add(state([67.58940864474208, -92.66494844493619, R], [-0.5583797742050024, 1.607863421755226, 0]))
  const world = worldOf(physics)
  const bat = world.movers[0]!
  /** The turning speed of the bat at each moment since it was knocked away. */
  const moments: { now: number; speed: number }[] = []
  world.onMoved = () => {
    if (bat.speed !== 0) moments.push({ now: world.now, speed: bat.speed })
  }
  for (let i = 0; i < 12 && moments.length === 0; i++) physics.step()
  const [first, last] = [moments[0]!, moments.at(-1)!]
  assert.ok(STEP - first.now > 0.002, 'there is time left in this step')
  assert.ok(last.speed < first.speed * 0.9, `the bat still turns with ${last.speed} instead of ${first.speed} rad/s`)
})
