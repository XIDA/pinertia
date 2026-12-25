// A ball that has just left a powered flipper gets the last part of its push made right a moment later, when it touches nothing any more. The judge
// knows that, and still finds every other turn in the air.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Solid, XYZ } from '../src/index.ts'
import { Watch } from '../src/testing.ts'
import { played } from './played.ts'
import { dice, flipper, open, R, state, STEP } from './support.ts'

test('a ball that rolls off the tip of a powered flipper is no fault, also without any gravity', () => {
  const faults: string[] = []
  for (let seed = 0; seed < 300; seed++) {
    const d = dice(seed)
    const bat = {
      ...flipper('bat', 0, 0, 1, { tipSpeed: { up: 12 }, tipWeight: d.pick([0.05, 0.3, 5]) }),
      grip: d.pick([0, 0.2, 1]),
    }
    const world = open([bat])
    const [along, angle] = [d.between(30, 72), (-25 * Math.PI) / 180]
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
    const [far, fast] = [9 + R + 0.01, d.between(0, 10)]
    world.add(state([along * cos - far * sin, along * sin + far * cos, R], [fast * cos, fast * sin, 0]))
    const watch = new Watch(world)
    world.power('bat', true, d.between(0, STEP))
    for (let step = 0; step < 40; step++) {
      const fault = watch.step()
      if (fault) faults.push(`seed ${seed}, step ${step}: ${fault}`)
    }
  }
  assert.deepEqual(faults, [])
})

test('every other turn near a flipper is a fault', () => {
  const [cos, sin] = [Math.cos((-25 * Math.PI) / 180), Math.sin((-25 * Math.PI) / 180)]
  /** It lies on the flipper, leaves it with 240 mm/s, and turns in the air after `share` of the step, by so many mm/s along the flipper and away from it. */
  const judge = (away: number, along = 0, share = 0.1, more: Partial<Extract<Solid['motion'], { is: 'hinge' }>> = {}) => {
    const bat = flipper('bat', 0, 0, 1, more)
    const at = (far: number, gap: number): XYZ => {
      const across = 9 + R + gap
      return [(40 + far) * cos - across * sin, (40 + far) * sin + across * cos, R]
    }
    const left = 0.04
    const gap = 240 * (share - left) * STEP
    const rest = (1 - share) * STEP
    const via = [
      { share: left, balls: { 1: at(0, 0) }, q: -25 },
      { share, balls: { 1: at(0, gap) }, q: -25 },
    ]
    return played([bat], { balls: { 1: at(0, 0) }, q: -25 }, { via, balls: { 1: at(along * rest, gap + (240 + away) * rest) }, q: -25 }).watch.step() // prettier-ignore
  }
  // The tip gets its 9 m/s evenly on the way between both stops. A touch gives a ball the speed of the middle of the motor tick, so half a tick of
  // that push can be wrong, less at a ball nearer to the axis. Gravity may add its own in each step.
  const [TICK, tip, sweep] = [1 / 3840, 72, (50 * Math.PI) / 180]
  const push = (9000 ** 2 / (2 * sweep * tip)) * (Math.hypot(40, 9 + R) / tip)
  const most = (push * TICK) / 2 + 9810 * STEP
  // It leaves after 0.04 of the step. The solver knows that when two ticks have passed.
  const after = (ticks: number): number => 0.04 + (ticks * TICK) / STEP
  for (const right of [judge(-0.95 * most), judge(0.95 * most), judge(-0.5 * most, 20), judge(-0.95 * most, 0, after(2))])
    assert.equal(right, undefined)
  const wrong = {
    'too much': judge(-1.05 * most),
    'too much toward it': judge(1.05 * most),
    'to a side': judge(0, 0.95 * most),
    'too late': judge(-0.95 * most, 0, after(2.5)),
    'without a coil': judge(-0.95 * most, 0, 0.1, { tipSpeed: undefined }),
    'with a weak coil': judge(-0.95 * most, 0, 0.1, { tipSpeed: { up: 4 } }),
  }
  for (const [name, fault] of Object.entries(wrong)) assert.match(fault ?? '', /turned at .* where nothing is/, name)
})
