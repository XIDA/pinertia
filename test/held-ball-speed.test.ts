// A held ball has no speed and no pull. What it did before must not change a carried part or a bounce, also not after loading a game.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World, SavedWorld } from '../src/index.ts'
import { floor, open, R, solid, state, wall } from './support.ts'

/** A carried wall will press ball 2 against ball 1, which is held and had this speed before. */
function table(speed: number): World {
  const carried = solid('carried', wall([[-60, 0], [60, 0]], 6), { motion: { is: 'carried', at: [0, 0, 0] } }) // prettier-ignore
  const physics = open([floor(), carried], [0, -1, -9.7], 2)
  physics.add(state([0, 200, R], [speed, 0, 0]))
  physics.step()
  physics.place(1, state([0, 90, R]))
  physics.hold(1, true)
  physics.add(state([1, 28, R]))
  return physics
}

function play(physics: World): void {
  const { at } = physics.where('carried')
  physics.carry('carried', { at: [0, Math.min(120, at[1] + 1)], angle: 0 })
  physics.step()
}

const seen = (physics: World): unknown => [physics.balls, physics.where('carried')]

test('the speed that a held ball had before does not count', () => {
  const [slow, fast] = [table(0), table(20)]
  for (let step = 0; step < 200; step++) {
    for (const physics of [slow, fast]) play(physics)
    assert.deepEqual(seen(fast), seen(slow), `step ${step}`)
  }
})

test('a game with a held ball goes on with the same bits after it is loaded', () => {
  const [first, loaded] = [table(20), table(0)]
  for (let step = 0; step < 10; step++) play(first)
  loaded.load(JSON.parse(JSON.stringify(first.save())) as SavedWorld)
  for (let step = 10; step < 200; step++) {
    for (const physics of [first, loaded]) play(physics)
    assert.deepEqual(seen(loaded), seen(first), `step ${step}`)
  }
})

test('a ball bounces on a held ball as high as on one that never moved', () => {
  for (const gravity of [9.81, 60]) {
    for (const height of [30, 50]) {
      for (const fell of [false, true]) {
        const physics = open([], [0, 0, -gravity], 2)
        const low = physics.add(state([0, 0, 0]))
        if (fell) physics.step()
        physics.place(low, state([0, 0, 0]))
        physics.hold(low, true)
        const high = physics.add(state([0, 0, 2 * R + height]))
        const share = topAfterBounce(physics, high) / height
        // Balls keep half of their speed, so a quarter of the height.
        assert.ok(Math.abs(share - 0.25) < 0.004, `${share} of ${height} mm at ${gravity} m/s², fell before: ${fell}`)
      }
    }
  }
})

function topAfterBounce(physics: World, id: number): number {
  let top = 0
  for (let step = 0; step < 400; step++) {
    physics.step()
    const { z, vz } = physics.balls.find((ball) => ball.id === id)!
    if (vz > 0) top = Math.max(top, z - 2 * R)
    else if (top > 0) return top
  }
  throw new Error('The ball never came down again')
}
