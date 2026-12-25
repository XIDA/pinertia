// A ball that has just left a powered flipper gets the last part of its push made right a moment later, when it touches nothing any more. The judge
// knows that, and still finds every other turn in the air.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Solid, XYZ } from '../src/index.ts'
import { Watch } from '../src/testing.ts'
import { played } from './played.ts'
import { dice, flipper, open, R, run, state, STEP } from './support.ts'

test('a ball that rolls off the tip of a powered flipper is no fault, also without any gravity', () => {
  const faults: string[] = []
  for (let seed = 0; seed < 300; seed++) {
    const d = dice(seed)
    const bat = {
      ...flipper('bat', 0, 0, 1, { tipSpeed: { up: 12 }, tipMass: d.pick([0.05, 0.3, 5]) }),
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
  const [TICK, tip, sweep] = [1 / 1920, 72, (50 * Math.PI) / 180]
  const push = (9000 ** 2 / (2 * sweep * tip)) * (Math.hypot(40, 9 + R) / tip)
  const most = (push * TICK) / 2 + 9810 * STEP
  // It leaves after 0.04 of the step. The solver knows that when a tick has passed.
  const after = (ticks: number): number => 0.04 + (ticks * TICK) / STEP
  for (const right of [judge(-0.95 * most), judge(0.95 * most), judge(-0.5 * most, 20), judge(-0.95 * most, 0, after(1))])
    assert.equal(right, undefined)
  const wrong = {
    'too much': judge(-1.05 * most),
    'too much toward it': judge(1.05 * most),
    'to a side': judge(0, 0.95 * most),
    'too late': judge(-0.95 * most, 0, after(1.25)),
    'without a coil': judge(-0.95 * most, 0, 0.1, { tipSpeed: undefined }),
    'with a weak coil': judge(-0.95 * most, 0, 0.1, { tipSpeed: { up: 4 } }),
  }
  for (const [name, fault] of Object.entries(wrong)) assert.match(fault ?? '', /turned at .* where nothing is/, name)
})

test('a ball that slides off while the flipper comes to its stop gets its last push there, and not later in the air', () => {
  // The flipper hardly turns, so the ball is still near it when the last motor rests. It matters where in the way of the flipper the ball slides off.
  let stopped = 0
  for (let game = 0; game < 1500; game++) {
    const d = dice(game)
    const stop = -25 + d.between(0.2, 1)
    const world = open([flipper('bat', 0, 0, 1, { stops: [-25, stop], tipSpeed: { up: 5 }, tipMass: 0.3 })])
    // Beside the round tip.
    const x = d.between(60, 63.5)
    const id = world.add({ at: [x, 31.91 - 0.4663 * x, R], velocity: [-6.8, -4.8, 0], bounce: 0, grip: 0 })
    for (let step = 0; step < 3; step++) world.step()
    world.power('bat', true, d.between(0, STEP))
    world.step()
    if (world.moved('bat') !== stop) continue
    stopped++
    const { vx, vy } = world.ball(id)!
    for (let step = 0; step < 3; step++) world.step()
    const later = world.ball(id)!
    assert.ok(Math.hypot(later.vx - vx, later.vy - vy) < 1e-9, `game ${game}: ${later.vx - vx}, ${later.vy - vy} m/s later`)
  }
  assert.ok(stopped > 500, `only ${stopped} stops`)
})

test('the judge finds nothing wrong when a ball runs along a flipper that swings, and gets its true speed after its last touch', () => {
  let hits = 0
  for (let speed = 2; speed <= 8; speed += 0.25) {
    const physics = open([flipper('bat', 0, 0, 1)])
    physics.power('bat', true)
    run(physics, 5)
    physics.add(state([51.6, 51.8, 20], [-speed, -5.9, 0]))
    const watch = new Watch(physics)
    for (let step = 0; step < 12; step++) {
      assert.equal(watch.step(), undefined, `${speed} m/s, step ${step}`)
      hits += physics.hits.length
    }
  }
  assert.ok(hits > 25, `only ${hits} hits`)
})
