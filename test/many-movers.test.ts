// Many flippers that all reach their stops in one step take no time away from the balls, and need no ball.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World } from '../src/index.ts'
import type { RunningWorld } from '../src/world/running-world.ts'
import { flipper, open, state, STEP } from './support.ts'

const MANY = 300
const press = (world: World): void => {
  for (let i = 0; i < MANY; i++) world.power(`flipper${i}`, true)
}
/** Rows of flippers that are all alike, so they arrive in the same moment. */
const table = (): World =>
  open(Array.from({ length: MANY }, (_, i) => flipper(`flipper${i}`, (i % 20) * 200, -500 - 200 * Math.floor(i / 20), 1)))

test('300 flippers that arrive together take no time away from a ball that flies far from them', () => {
  const world = table()
  world.add(state([0, 500, 0], [1, 0, 0]))
  press(world)
  for (let step = 1; step <= 60; step++) {
    world.step()
    assert.equal(world.strained, null, `step ${step}`)
    assert.ok(Math.abs(world.balls[0]!.x - 1000 * step * STEP) < 1e-9, `step ${step}: the ball is at ${world.balls[0]!.x}`)
  }
  for (let i = 0; i < MANY; i++) assert.equal(world.moved(`flipper${i}`), 25)
})

test('a step that gives up is no error in a world without a ball, and names none', () => {
  const [empty, left] = [table(), table()]
  left.remove(left.add(state([0, 500, 0])))
  for (const world of [empty, left]) {
    // Far too few for these flippers.
    ;(world as RunningWorld)['solver'].maxEvents = 1
    press(world)
    for (let step = 0; step < 60; step++) {
      world.step()
      assert.equal(world.strained, null)
    }
    assert.ok((world as RunningWorld)['solver'].stepsGivenUp > 0, 'no step gave up')
  }
})
