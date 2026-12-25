// Two balls on one flipper feel each other through it, whoever lies on another one.
import assert from 'node:assert/strict'
import test from 'node:test'
import { flipper, floor, open, R, SLOPE, state } from './support.ts'

const FAR = 1000
/** Ways of two balls that one flipper shoots. A third ball lies on another flipper, and `when` says how many of the two are there before it. */
function shoot(when: number): number[] {
  const physics = open([floor(-500, -500, 2000, 1000), flipper('bat', 0, 0, 1), flipper('far bat', FAR, 0, 1)], SLOPE, 3)
  const balls = [state([20, 16.2, R]), state([49, 3, R])]
  balls.splice(when, 0, state([FAR + 40, 6.8, R]))
  const ids = balls.map((ball) => physics.add(ball))
  const all: number[] = []
  for (let step = 0; step < 60; step++) {
    if (step === 4) for (const id of ['bat', 'far bat']) physics.power(id, true)
    physics.step()
    for (const [i, id] of ids.entries()) {
      const { x, y, vx, vy } = physics.ball(id)!
      if (i !== when) all.push(x, y, vx, vy)
    }
  }
  return all
}

test('a ball on another flipper changes no shot of two balls, whatever its number is', () => {
  const last = shoot(2)
  assert.ok(Math.max(...last) > 100, 'the balls must fly')
  assert.deepEqual(shoot(1), last)
  assert.deepEqual(shoot(0), last)
})
