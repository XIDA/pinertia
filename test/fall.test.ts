// A ball in the air and on a slope is where the formula of a steady fall says, after any time and however the steps are cut.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World, XYZ } from '../src/index.ts'
import { plus } from '../src/base/vectors.ts'
import { flipper, floor, open, R, SLOPE, state, STEP } from './support.ts'

/** Rounding of a second of steps, in mm and in m/s. */
const [NEAR, SAME_SPEED] = [1e-6, 1e-9]

/** Presses of a flipper far away cut each step into two pieces. */
const cut = (physics: World, step: number): void => physics.power('far', step % 2 === 0, (0.1 + ((step * 7) % 9) / 10) * STEP)

function fall(at: XYZ, velocity: XYZ, by: XYZ, isCut: boolean, along: 1 | 0 = 1): void {
  const physics = open([floor(-500, -3000, 500, 3000), flipper('far', 9000, 0, 1)], SLOPE)
  physics.add(state(at, velocity))
  for (let step = 1; step <= 240; step++) {
    if (isCut) cut(physics, step)
    physics.step()
    const time = step * STEP
    const { x, y, z, vx, vy, vz } = physics.balls[0]!
    const expected = plus(plus(at, velocity, 1000 * time), by, 500 * time * time)
    const speed = plus(velocity, by, time)
    for (let i = 0; i < 2 + along; i++) {
      const [place, moves] = [[x, y, z][i]!, [vx, vy, vz][i]!]
      assert.ok(Math.abs(place - expected[i]!) < NEAR, `step ${step}: ${place} mm, not ${expected[i]}`)
      if (along) assert.ok(Math.abs(moves - speed[i]!) < SAME_SPEED, `step ${step}: ${moves} m/s, not ${speed[i]}`)
    }
  }
  physics.free()
}

for (const isCut of [false, true]) {
  const how = isCut ? ', also when presses cut the steps' : ''
  test(`a ball falls as far as the formula says${how}`, () => fall([0, 0, 8000], [0, 0, 0], SLOPE, isCut))
  test(`and so does one that is thrown${how}`, () => fall([0, 0, 3000], [1, 3, 5], SLOPE, isCut))
  // A solid ball that rolls gets 5/7 of the push of the slope: 2/5 of its mass counts once more for the turning.
  test(`it rolls down a slope as far as the formula says${how}`, () =>
    fall([0, 0, R], [0, 0, 0], [0, (SLOPE[1] * 5) / 7, 0], isCut, 0))
}

test('own gravity falls the same way, and a force that takes gravity away lets the ball stay where it is', () => {
  const physics = open([], SLOPE, 2)
  const own = physics.add({ ...state([0, 0, 0]), gravity: [2, 0, -3] })
  const still = physics.add(state([500, 0, 0]))
  physics.force = ({ id }) => (id === still ? [-SLOPE[0], -SLOPE[1], -SLOPE[2]] : null)
  for (let step = 0; step < 240; step++) physics.step()
  const [a, b] = [physics.balls.find((ball) => ball.id === own)!, physics.balls.find((ball) => ball.id === still)!]
  assert.ok(Math.abs(a.x - 1000) < NEAR && Math.abs(a.z + 1500) < NEAR, `${a.x}, ${a.z}`)
  assert.deepEqual([b.x, b.y, b.z, b.vx, b.vy, b.vz], [500, 0, 0, 0, 0, 0])
  physics.free()
})

test('a force of any number of steps gives its whole push', () => {
  for (const steps of [1, 2, 7]) {
    const physics = open([floor()], SLOPE)
    const id = physics.add(state([0, 0, 300]))
    let step = 0
    physics.force = () => (step < steps ? [24, 0, 0] : null)
    for (; step < 20; step++) physics.step()
    const { vx, vz } = physics.balls.find((ball) => ball.id === id)!
    assert.ok(Math.abs(vx - 24 * steps * STEP) < SAME_SPEED && Math.abs(vz - 20 * SLOPE[2] * STEP) < SAME_SPEED, `${vx}, ${vz}`)
    physics.free()
  }
})

test('a ball at rest shows no speed, and one that a game puts at its own place in each step still rolls down', () => {
  const physics = open([floor(-500, -3000, 500, 3000)], SLOPE)
  const id = physics.add(state([0, 0, R]))
  for (let step = 0; step < 240; step++) {
    physics.step()
    const { x, y, z, vx, vy, vz, sx, sy, sz } = physics.balls[0]!
    assert.ok(Math.abs(vz) < SAME_SPEED, `step ${step}: ${vz}`)
    physics.place(id, state([x, y, z], [vx, vy, vz], [sx, sy, sz]))
  }
  assert.ok(Math.abs(physics.balls[0]!.y - (500 * SLOPE[1] * 5) / 7) < 0.01, `${physics.balls[0]!.y}`)
  physics.free()
})
