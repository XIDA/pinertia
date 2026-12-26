// A ball that rolls off the round end of a flipper is never held there. These random games are the ones, out of 40,000, in which it once stood still for a
// step and lost 1.5 to 3 m/s: the solver let it come nearer over a gap that the search already took for a touch.
import assert from 'node:assert/strict'
import test from 'node:test'
import { ballOf, dice, open, solid, STILL } from './support.ts'

/** Returns the slowest and the fastest speed of the ball in 25 steps. */
function play(seed: number): { least: number; most: number } {
  const { between, pick, next } = dice(seed)
  const gravity = pick([STILL, [0, -1.11, 0], [0, -9.81, 0]] as const)
  const length = between(30, 110)
  const side = pick([-1, 1])
  const stops = pick([
    [-25 * side, between(20, 70) * side],
    [-25, 25],
  ] as const)
  const shape = {
    is: 'wall',
    path: [
      [0, 0],
      [length * side, 0],
    ],
    thick: between(8, 24),
    thickEnd: between(4, 14),
    bottom: -40,
    top: 40,
  } as const
  const tipSpeed = { up: between(2, 12) }
  const weight = next() < 0.6 ? { tipMass: pick([0.05, 0.2, 0.5, 2]) } : {}
  const motion = { is: 'hinge', at: [0, 0, 0], stops, tipSpeed, ...weight } as const
  const physics = open([solid('bat', shape, { motion, bounce: pick([0, 0.3, 0.5, 0.8]), grip: pick([0, 0.2, 1]) })], gravity)
  const radius = pick([13.5, between(3, 30)])
  const others = pick([1, 1, 2, 3]) - 1
  const period = Math.floor(between(5, 60))
  const at = [between(-20, length + 20) * side, between(30, 80) * pick([1, 1, -1]), 0] as const
  physics.add({ at, radius, mass: (radius / 13.5) ** 3, velocity: [between(-6, 6), -Math.sign(at[1]) * between(0, 7), 0] })
  // The search had more balls. The same numbers must follow.
  for (let i = 0; i < 5 * others; i++) next()
  const speeds: number[] = []
  for (let step = 0; step < 25; step++) {
    if (step % period === 0) physics.power('bat', (step / period) % 2 === 0, next() * 0.004)
    physics.step()
    const { vx, vy } = ballOf(physics)
    speeds.push(Math.hypot(vx, vy))
  }
  return { least: Math.min(...speeds), most: Math.max(...speeds) }
}

test('a ball is not held on the round end of a flipper', () => {
  for (const seed of [465, 4051, 6789, 9355, 13695, 16219, 30230, 31455, 36474]) {
    const { least, most } = play(seed)
    assert.ok(most > 1 && least > 0.1, `seed ${seed}: from ${most} to ${least} m/s`)
  }
})
