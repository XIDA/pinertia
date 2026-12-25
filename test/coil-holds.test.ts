// A coil presses a flipper against its stop. What balls knock away from there, it pushes back to the stop, and never farther away.
import assert from 'node:assert/strict'
import test from 'node:test'
import { applyImpulse, impulse } from '../src/solver/joint-push.ts'
import { Ball, Contact, Mover, Part, SolverWorld } from '../src/solver/world.ts'

/** The speed of a flipper after a joint solve in which nothing pushes it. Its coil can still take 0.1 of its speed, and a push of 1 turns it by 1. */
function speedOf(isRaised: boolean, position: number, speed: number): number {
  const mover = Object.assign(new Mover(), { low: 0, high: 1, inverseInertia: 1, atStop: true })
  Object.assign(mover, { on: isRaised, position, speed, speedBefore: speed, holdBefore: 0.1 })
  const part = Object.assign(new Part(), { mover: 0 })
  const world = Object.assign(new SolverWorld(), { balls: [new Ball()], parts: [part], movers: [mover] })
  Object.assign(impulse, { push: 0, rubX: 0, rubY: 0, rubZ: 0 })
  applyImpulse(world, Object.assign(new Contact(), { ball: 0, part: 0 }))
  return mover.speed
}

test('a coil holds a flipper that a ball knocked away from its stop in the same moment', () => {
  for (const away of [0, 1e-6]) {
    // First less than the coil can take, and then more.
    assert.equal(speedOf(true, 1 - away, -0.05), 0)
    assert.equal(speedOf(false, away, 0.05), 0)
    assert.equal(speedOf(true, 1 - away, -0.5), -0.4)
    assert.equal(speedOf(false, away, 0.5), 0.4)
  }
  // On its way back, nothing slows it.
  assert.equal(speedOf(true, 1 - 1e-6, 0.5), 0.5)
  assert.equal(speedOf(false, 1e-6, -0.5), -0.5)
})
