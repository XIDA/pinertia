// Sensors see every ball that crosses them, once in and once out, at the right time.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Shape } from '../src/index.ts'
import type { XYZ } from '../src/base/units.ts'
import { crossings } from '../src/world/crossings.ts'
import { PlacedSolid } from '../src/world/solids.ts'
import { crossed, dice, near, open, R, run, sensor, solid, state, STEP, wall } from './support.ts'

const line = (y: number, r: number) => sensor('line', wall([[-60, y], [60, y]], r)) // prettier-ignore

test('a fast ball crosses a line of 1 mm', () => {
  const d = dice(1)
  const physics = open([line(300, 0.5)])
  const id = physics.add(state([0, 0, 20]))
  for (let i = 0; i < 1000; i++) {
    const [speed, far] = [d.between(1, 25), d.between(20, 80)]
    physics.place(id, state([0, 300 - far, 20], [0, speed, 0]))
    const crossings = crossed(physics, Math.ceil((far + 40) / speed / 1000 / STEP))
    assert.deepEqual(crossings.map(({ what }) => what), ['enter', 'leave']) // prettier-ignore
    assert.ok(
      near(crossings[0]!.after * speed * 1000, far - 0.5, 0.05),
      `${speed} m/s: enters after ${crossings[0]!.after * speed * 1000} mm`,
    )
    assert.ok(near(crossings[0]!.speed, speed, 1e-6))
  }
})

test('a ball that crosses, bounces, and comes back is seen twice, also inside of one step', () => {
  const d = dice(2)
  const physics = open([solid('wall', wall([[-60, 40], [60, 40]]), { bounce: 0.9 }), line(15, 0.25)]) // prettier-ignore
  const id = physics.add(state([0, -50, 20]))
  let insideOneStep = 0
  for (let i = 0; i < 1000; i++) {
    const speed = d.between(1, 15)
    physics.place(id, state([0, d.between(-35, -5), 20], [0, speed, 0]))
    let seen = ''
    for (let k = 0; k < 90 / speed / 1000 / STEP + 2; k++) {
      const now = crossed(physics, 1)
        .filter(({ solid: id }) => id === 'line')
        .map(({ what }) => what)
        .join(' ')
      if (now === 'enter leave enter leave') insideOneStep++
      seen += `${now} `
    }
    assert.equal(seen.split(' ').filter(Boolean).join(' '), 'enter leave enter leave', `${speed} m/s`)
  }
  assert.ok(insideOneStep > 100, `only ${insideOneStep} came back inside of one step`)
})

test('a crossing tells which way the ball went at that moment, also when it bounces in the same step', () => {
  const d = dice(3)
  const physics = open([solid('wall', wall([[-90, 40], [90, 40]]), { bounce: 0.9, grip: 0 }), line(15, 0.25)]) // prettier-ignore
  const id = physics.add(state([0, -50, 20]))
  for (let i = 0; i < 300; i++) {
    const [speed, lean] = [d.between(1, 15), d.between(-0.5, 0.5)]
    const [x, y] = [Math.sin(lean), Math.cos(lean)]
    physics.place(id, state([0, d.between(-35, -5), 20], [x * speed, y * speed, 0]))
    const [enter, leave, back, gone] = crossed(physics, Math.ceil(120 / speed / 1000 / STEP) + 2).filter(
      ({ solid: id }) => id === 'line',
    )
    // On its way in, the side that it comes from. On its way out, the side that it goes to.
    for (const [crossing, away] of [
      [enter!, [-x, -y, 0]],
      [leave!, [x, y, 0]],
    ] as const)
      crossing.away.forEach((share, k) =>
        assert.ok(near(share, away[k]!, 1e-6), `${crossing.what} at ${speed} m/s: ${crossing.away}`),
      )
    assert.ok(back!.away[1] > 0.7 && gone!.away[1] < -0.7, `on its way back: ${back!.away} and ${gone!.away}`)
  }
})

test('a very slow ball enters once, and leaves when it is put elsewhere', () => {
  const physics = open([line(15, 0.25)])
  const id = physics.add(state([0, -50, 20]))
  for (const speed of [0.00002, 0.0002, 0.002, 0.02]) {
    physics.place(id, state([0, 14.735, 20], [0, speed, 0]))
    const entered = crossed(physics, Math.min(1000, Math.ceil(0.03 / speed / 1000 / STEP)))
    assert.deepEqual(entered.map(({ what }) => what), ['enter'], `${speed} m/s`) // prettier-ignore
    physics.place(id, state([0, -50, 20]))
    assert.deepEqual(crossed(physics, 1).map(({ what }) => what), ['leave']) // prettier-ignore
  }
})

test('a sensor that moves or is round sees balls too, and forgets them when it is switched off', () => {
  const ring = sensor('ring', { is: 'arc', at: [0, 0], radius: 60, start: 0, sweep: 360, thick: 4, bottom: 0, top: 40 })
  const physics = open([ring, { ...line(300, 2), motion: { is: 'slide', along: [0, 1, 0] } }])
  const id = physics.add(state([0, 0, 20], [0, 2, 0]))
  assert.deepEqual(crossed(physics, 12).map(({ what, solid: id }) => `${what} ${id}`), ['enter ring', 'leave ring']) // prettier-ignore
  physics.place(id, state([0, 100, 20]))
  run(physics, 60, () => physics.aim('line', physics.moved('line') - 10))
  assert.ok(near(physics.moved('line'), -600, 1e-6))
  assert.deepEqual(crossed(physics, 1), [])
  physics.place(id, state([0, 60, 20]))
  assert.deepEqual(crossed(physics, 1).map(({ what }) => what), ['enter']) // prettier-ignore
  physics.switch('ring', false)
  physics.place(id, state([0, 0, 20]))
  assert.deepEqual(crossed(physics, 1), [])
})

test('a ball that goes along the border of a long sensor looks only at the pieces nearby, and sees the same', () => {
  const d = dice(9)
  const shapes: Shape[] = [
    wall(
      Array.from({ length: 40 }, (_, i) => [i * 25, i % 3] as const),
      6,
      0,
      R,
    ),
    { is: 'arc', at: [500, 80], radius: 60, start: 20, sweep: 200, thick: 6, bottom: 0, top: 30 },
  ]
  const placed = new PlacedSolid(sensor('zone', shapes))
  let looks = 0
  const crossingsOn = (from: XYZ, to: XYZ, isFast: boolean) =>
    crossings(
      [
        { time: 0, at: from },
        { time: STEP, at: to },
      ],
      {
        gap: (point) => (looks++, placed.gap(point)),
        gapNear: (point, reach) => (isFast ? placed.gapNear(point, reach) : (there) => placed.gap(there)),
        speedAt: () => 0,
      },
      false,
    )
  let seen = 0
  for (let i = 0; i < 300; i++) {
    const [x, y] = [d.between(0, 900), d.between(-9, 9)]
    // Half of them exactly as high as the sensor.
    const from: XYZ = [x, y, i % 2 ? R : R + d.between(-0.02, 0.02)]
    const to: XYZ = [x + d.between(-45, 45), y + d.between(-1, 1), from[2]]
    looks = 0
    const found = crossingsOn(from, to, true)
    assert.ok(looks < 40, `${looks} looks at all of its pieces`)
    assert.deepEqual(found, crossingsOn(from, to, false))
    seen += found.length
  }
  assert.ok(seen > 100, `only ${seen} crossings`)
})
