// Solids that move: arms, presses, lifting ramps, and flippers. No ball gets through, and a press keeps its exact time.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Shape, World, Solid, XYZ } from '../src/index.ts'
import { rotate } from '../src/testing/reference.ts'
import { ballOf, dice, flipper, floor, near, open, R, run, SLOPE, solid, state, STEP, STILL, wall } from './support.ts'

const PARKED: XYZ = [0, 900, 900]

/** Moves a solid home at the speed that it can stand. */
function home(physics: World, id: string, change: number): void {
  while (physics.moved(id) !== 0) {
    const q = physics.moved(id)
    physics.aim(id, Math.sign(q) * Math.max(0, Math.abs(q) - change))
    physics.step()
  }
}

test('no ball gets through a turning arm with 11 m/s at its end', () => {
  const d = dice(1)
  const physics = open([solid('arm', wall([[-70, 0], [70, 0]], 4), { motion: { is: 'turn', at: STILL } })]) // prettier-ignore
  const id = physics.add(state([200, 0, 20]))
  const change = ((11 / 0.074) * STEP * 180) / Math.PI
  let hits = 0
  for (let i = 0; i < 1000; i++) {
    const [angle, beside, far, way] = [d.between(0, 360), d.between(-60, 60), d.between(100, 130), d.pick([-1, 1])]
    const [start, goal] = [rotate([far, 0, 20], STILL, [0, 0, 1], angle), rotate([0, beside, 20], STILL, [0, 0, 1], angle)]
    const length = Math.hypot(goal[0] - start[0], goal[1] - start[1])
    const speed = d.between(0, 10) / length
    physics.place(id, state(start, [(goal[0] - start[0]) * speed, (goal[1] - start[1]) * speed, 0]))
    for (let k = 0; k < 15; k++) {
      physics.aim('arm', physics.moved('arm') + way * change)
      physics.step()
      hits += physics.hits.length
      const { x, y } = ballOf(physics)
      const [along, off] = rotate([x, y, 0], STILL, [0, 0, 1], -physics.moved('arm'))
      const gap = Math.hypot(along - Math.max(-70, Math.min(70, along)), off) - 4 - R
      assert.ok(gap > -0.01, `shot ${i}: ${-gap} mm inside`)
    }
  }
  assert.ok(hits > 500)
})

test('a press that would squeeze a ball waits and says so', () => {
  const d = dice(2)
  const press = solid('press', wall([[-60, 60], [60, 60]]), { motion: { is: 'slide', along: [0, -1, 0] } }) // prettier-ignore
  const physics = open([solid('wall', wall([[-200, -40], [200, -40]])), press]) // prettier-ignore
  const id = physics.add(state(PARKED))
  for (let i = 0; i < 100; i++) {
    physics.place(id, state(PARKED))
    home(physics, 'press', 40)
    physics.place(id, state([d.between(-30, 30), 0, 20]))
    const change = d.between(0.2, 3) * 1000 * STEP
    let isBlocked = false
    for (let k = 0; k < 200 && !isBlocked; k++) {
      physics.aim('press', physics.moved('press') + change)
      physics.step()
      isBlocked = physics.blocked('press')
      const { y } = ballOf(physics)
      assert.ok(y + 35 - R > -0.01 && 60 - physics.moved('press') - 5 - y - R > -0.01, `shot ${i}: ball at ${y}`)
    }
    assert.ok(isBlocked, `shot ${i}: it never says "blocked"`)
  }
})

test('no ball falls through a lifting ramp', () => {
  const d = dice(3)
  const lift = solid('bridge', { is: 'road', path: [[0, 0, 50], [0, 200, 50]], width: 60, side: 0 }, { motion: { is: 'turn', at: [0, 0, 50], axis: [1, 0, 0] } }) // prettier-ignore
  const physics = open([lift], SLOPE)
  const id = physics.add(state(PARKED))
  let hits = 0
  for (let i = 0; i < 1000; i++) {
    physics.hold(id, true)
    home(physics, 'bridge', 10)
    physics.place(id, state([d.between(-15, 15), d.between(40, 170), d.between(90, 150)], [0, 0, -d.between(0, 10)]))
    physics.hold(id, false)
    const change = (d.between(-11, 11) / 0.2023) * STEP * (180 / Math.PI)
    for (let k = 0; k < 20; k++) {
      physics.aim('bridge', Math.max(-34, Math.min(34, physics.moved('bridge') + change)))
      physics.step()
      hits += physics.hits.length
      const { x, y, z } = ballOf(physics)
      const own = rotate([x, y, z], [0, 0, 50], [1, 0, 0], -physics.moved('bridge'))
      if (Math.abs(own[0]) > 25 || own[1] < 5 || own[1] > 195) break
      assert.ok(own[2] - 50 > R - 0.01, `shot ${i}: ${own[2] - 50} mm above the ramp`)
    }
  }
  assert.ok(hits > 500)
})

/** Two flippers that differ in everything. */
const LEFT = flipper('left', -85, 100, 1)
const RIGHT: Solid = {
  ...solid('right', { is: 'wall', path: [[85, 100], [33, 100]], thick: 14, thickEnd: 10, bottom: 5, top: 30 }), // prettier-ignore
  motion: { is: 'hinge', at: [85, 100, 0], axis: [0, 0, -1], stops: [-17, 34], tipSpeed: { up: 5, down: 2 }, tipWeight: 0.2 },
}

test('a flipper follows its coil exactly, for taps and double presses inside of one step too', () => {
  const cases = {
    'one tap': [0.3, 0.7],
    'half a step later': [0.8, 2.5],
    long: [0.1, 9.6],
    'two presses': [0.4, 2.1, 5.3, 6.9],
    'two in one step': [0.1, 0.3, 0.5, 0.9],
  }
  for (const bat of [LEFT, RIGHT]) {
    const { stops, tipSpeed } = bat.motion as { stops: readonly [number, number]; tipSpeed: { up: number; down: number } }
    const far = bat === LEFT ? 0.081 : 0.057
    const pull = (tip: number): number => (tip / far) ** 2 / (2 * (stops[1] - stops[0])) * (180 / Math.PI) ** 2 // prettier-ignore
    for (const [name, times] of Object.entries(cases)) {
      const physics = open([bat])
      let [q, speed] = [stops[0], 0]
      for (let k = 0; k < 20; k++) {
        times.forEach((time, i) => Math.floor(time) === k && physics.power(bat.id, i % 2 === 0, (time - k) * STEP))
        physics.step()
        const parts = 4000
        for (let j = 0; j < parts; j++) {
          const isOn = times.filter((time) => time <= k + (j + 0.5) / parts).length % 2 === 1
          speed += ((isOn ? pull(tipSpeed.up) : -pull(tipSpeed.down)) * STEP) / parts
          q += (speed * STEP) / parts
          if (q >= stops[1] || q <= stops[0]) [q, speed] = [q >= stops[1] ? stops[1] : stops[0], 0]
        }
        assert.ok(
          near(physics.moved(bat.id), q, 0.1),
          `${bat.id}, ${name}, step ${k}: ${physics.moved(bat.id)} instead of ${q} degrees`,
        )
      }
    }
  }
})

test('the end of a flipper reaches its stop with tipSpeed', () => {
  // Even acceleration over 50 degrees: this long, and the way grows with the square of the time.
  const lasts = (2 * 50 * (Math.PI / 180) * 0.081) / 9
  const physics = open([LEFT])
  physics.power('left', true)
  for (let k = 1; k * STEP < lasts; k++) {
    physics.step()
    const q = -25 + 50 * ((k * STEP) / lasts) ** 2
    assert.ok(near(physics.moved('left'), q, 1e-6), `step ${k}: ${physics.moved('left')} instead of ${q} degrees`)
  }
  physics.step()
  assert.ok(near(physics.moved('left'), 25, 1e-9))
})

test('the far end of an arc is its farthest point, also between its ends', () => {
  // The axis is 100 mm beside its middle, so the point straight ahead is the farthest one: 100 + 50 + 3 mm.
  const bow: Shape = { is: 'arc', at: [100, 0], radius: 50, start: -60, sweep: 120, thick: 6, top: 40 }
  const motion = { is: 'hinge', at: STILL, stops: [0, 50], tipSpeed: { up: 9 } } as const
  const physics = open([solid('bow', bow, { motion })])
  const lasts = (2 * 50 * (Math.PI / 180) * 0.153) / 9
  physics.power('bow', true)
  run(physics, Math.floor(lasts / STEP))
  const wanted = 50 * ((Math.floor(lasts / STEP) * STEP) / lasts) ** 2
  assert.ok(near(physics.moved('bow'), wanted, 1e-6), `${physics.moved('bow')} instead of ${wanted} degrees`)
})

test('a press that still waits is gone with its flipper', () => {
  const physics = open([LEFT])
  physics.power('left', true, 5 * STEP)
  physics.remove('left')
  run(physics, 10)
  physics.put(LEFT)
  physics.power('left', true, 5 * STEP)
  physics.remove('left')
  physics.put(LEFT)
  run(physics, 10)
  assert.equal(physics.moved('left'), -25, 'a new one with the same name does not get the press')
})

test('no ball gets through a flipper, with taps, double presses, and long presses', () => {
  const d = dice(4)
  const physics = open([floor(), LEFT, RIGHT], SLOPE)
  const id = physics.add(state([0, 500, R]))
  let hits = 0
  for (let i = 0; i < 1000; i++) {
    const isLeft = i % 2 === 0
    const [bat, side, length, thick] = isLeft ? [LEFT, 1, 72, 9] : [RIGHT, -1, 52, 7]
    physics.place(id, state([0, 500, R]))
    for (const { id: flipper } of [LEFT, RIGHT]) physics.power(flipper, false)
    run(physics, 25)
    const [speed, above] = [d.between(0.2, 4.2), d.between(22, 82)]
    physics.place(id, state([side * (-85 + d.between(10, length - 4)), 100 + thick + R + above, R], [0, -speed, 0]))
    const start = (above / 1000 / speed / STEP) * d.between(0.3, 1.1)
    const ends = [[], [0.4 * d.next()], [d.between(0, 3)], [d.between(0.3, 2), 3, d.between(3, 6)]]
    const times = [start, ...d.pick(ends).map((later) => start + later)]
    for (let k = 0, wasAbove = true; k < 35; k++) {
      times.forEach((time, j) => Math.floor(time) === k && physics.power(bat.id, j % 2 === 0, (time - k) * STEP))
      physics.step()
      if (physics.hits.some((hit) => hit.solid === bat.id)) hits++
      const { x, y } = ballOf(physics)
      const own = rotate([x, y, 0], [side * -85, 100, 0], [0, 0, side], -physics.moved(bat.id))
      const along = (own[0] + side * 85) * side
      if (along < 4 || along > length - 4) break
      const isAbove = own[1] > 100
      assert.equal(isAbove, wasAbove, `shot ${i}, step ${k}: through ${bat.id}`)
      wasAbove = isAbove
    }
  }
  assert.ok(hits > 700, `only ${hits} hits`)
})
