// The game asks for a place while it is asked about a hit, in the middle of a step. The answer counts for the balls as they are then, not as they were before the step.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World } from '../src/index.ts'
import { near, open, R, solid, state, STEP, STILL, wall } from './support.ts'

const SPEED = 20
/** The bell rings after this part of the step. Until then, the other ball flies 75 mm. */
const WHEN = 0.9
const WAY = SPEED * 1000 * STEP * WHEN

/** A ball rings the bell. The other one comes from `start` along x, and `ask` runs when it is at `start - WAY`. */
function whenItRings(start: number, ask: (physics: World) => void): void {
  let asked = 0
  const decide = (): 'bounce' => {
    if (asked++ === 0) ask(physics)
    return 'bounce'
  }
  const bell = solid('bell', wall([[-500, 0], [-500, 100]]), { decide }) // prettier-ignore
  const gate = solid('gate', wall([[0, -60], [0, 60]], 2)) // prettier-ignore
  const physics: World = open([bell, gate], STILL, 3)
  physics.switch('gate', false)
  physics.add(state([-495 + R + 10 * 1000 * STEP * WHEN, 50, R], [-10, 0, 0]))
  physics.add(state([start, 0, R], [-SPEED, 0, 0]))
  physics.step()
  assert.equal(asked, 1)
}

test('a place is not free while a ball is there', () =>
  whenItRings(WAY, (physics) => assert.equal(physics.isFree([0, 0, R], R), false)))

test('a place that a ball has left is free', () => whenItRings(0, (physics) => assert.equal(physics.isFree([0, 0, R], R), true)))

test('`ahead` meets a ball where it is', () =>
  whenItRings(300, (physics) => {
    const { at } = physics.ahead([0, 0, R], [600, 0, 0], R)!
    assert.ok(near(at[0], 300 - WAY - 2 * R, 0.01), `it stops at ${at[0]}, and the ball is at ${300 - WAY}`)
  }))
