// Sensors see every ball that crosses them, once in and once out, at the right time.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Shape } from '../src/index.ts'
import type { XYZ } from '../src/base/units.ts'
import { crossings } from '../src/world/crossings.ts'
import type { RunningWorld } from '../src/world/running-world.ts'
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

test('a ball that is removed inside of a sensor is forgotten, so no save grows', () => {
  const physics = open([line(0, 5)])
  for (let i = 0; i < 3; i++) {
    const id = physics.add(state([0, 0, 20]))
    assert.deepEqual(crossed(physics, 1).map(({ what }) => what), ['enter']) // prettier-ignore
    physics.remove(id)
    assert.deepEqual(crossed(physics, 1), [])
  }
  assert.deepEqual((physics.save().data as { sensors: unknown }).sensors, [['line', []]])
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
        stays: (isInside, from, to, gap) => isFast && placed.stays(isInside, from, to, gap),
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

test('a ball that goes straight along the border of a wall needs few looks, and sees the same', () => {
  const d = dice(12)
  let [stays, seen] = [0, 0]
  for (let i = 0; i < 600; i++) {
    const r = d.between(0.5, 8)
    const thickEnd = i % 3 === 0 ? 2 * d.between(0.5, 8) : 2 * r
    const placed = new PlacedSolid(sensor('zone', { is: 'wall', path: [[-300, 0], [d.between(0, 300), 0]], thick: 2 * r, thickEnd, top: R })) // prettier-ignore
    // Along its side, its upper edge, or its upper end, at the border, a little beside it, and with a little turn.
    const beside = d.pick([0, 0.005, 0.01, 0.015, 0.02, d.between(-0.03, 0.05)])
    const [y, z] = d.pick([[r + beside, 5], [0, R + beside], [r + beside, R + beside]] as const) // prettier-ignore
    const x = d.between(-330, 300)
    const turn = d.pick([0, 0, d.between(-0.02, 0.02)])
    const [from, to]: XYZ[] = [[x, y, z], [x + d.pick([1, -1]) * d.between(5, 60), y + turn, z + turn]] // prettier-ignore
    const wasInside = i % 2 === 0
    let looks = 0
    const look = (isFast: boolean) =>
      crossings(
        [
          { time: 0, at: from! },
          { time: STEP, at: to! },
        ],
        {
          gap: (point) => (looks++, placed.gap(point)),
          gapNear: () => (point) => (looks++, placed.gap(point)),
          stays: (isInside, a, b, gap) => {
            const stays = isFast && placed.stays(isInside, a, b, gap)
            for (let k = 0; stays && k <= 200; k++) {
              const there = placed.gap(a.map((x, axis) => x + ((b[axis]! - x) * k) / 200) as unknown as XYZ)
              assert.equal(there < gap, isInside)
            }
            return stays
          },
          speedAt: () => 0,
        },
        wasInside,
      )
    const slow = look(false)
    const all = looks
    looks = 0
    assert.deepEqual(look(true), slow, `way ${i}`)
    if (all > 500 && looks < 40) stays++
    // Exactly on the border, only rounding decides, so nobody can say it for the whole way.
    if (all > 500 && slow.length === 0 && ![0.01, 0.02].includes(beside))
      assert.ok(looks < 40, `way ${i}: ${looks} looks, and ${all} without the short way`)
    seen += slow.length
  }
  assert.ok(stays > 100 && seen > 100, `${stays} short ways, and ${seen} crossings`)
})

test('a ball that goes over the border of a wall in a flat angle crosses it, whichever look finds it', () => {
  const placed = new PlacedSolid(sensor('zone', wall([[-300, 0], [300, 0]], 5, 0, R))) // prettier-ignore
  const looksAt = new Set<number>()
  for (const wasInside of [false, true])
    for (let i = 0; i < 400; i++) {
      // It is in at 5.01 and out at 5.02. In each look, it goes on by 0.01, and it crosses in one of the first 60.
      const [border, way] = [wasInside ? 5.02 : 5.01, wasInside ? 0.005 : -0.005]
      const share = (i + 0.5) / 400
      const [from, to]: XYZ[] = [[0, border - way * share, 5], [0.6, border + way * (1 - share), 5]] // prettier-ignore
      let looks = 0
      const look = (isFast: boolean) =>
        crossings(
          [
            { time: 0, at: from! },
            { time: STEP, at: to! },
          ],
          {
            gap: (point) => (looks++, placed.gap(point)),
            gapNear: () => (point) => (looks++, placed.gap(point)),
            stays: (isInside, a, b, gap) => isFast && placed.stays(isInside, a, b, gap),
            speedAt: () => 0,
          },
          wasInside,
        )
      const slow = look(false)
      assert.equal(slow.length, 1)
      looksAt.add(Math.round((slow[0]!.time / STEP) * looks))
      assert.deepEqual(look(true), slow, `${wasInside ? 'out' : 'in'}, way ${i}`)
    }
  assert.ok(looksAt.size > 50, `${looksAt.size}`)
})

test('where the axis of a sensor that turns has its point changes nothing, only its line counts', () => {
  const lean = Math.SQRT1_2
  for (const axis of [
    [0, 0, 1],
    [0, 1, 0],
    [lean, 0, lean],
  ] as const) {
    // prettier-ignore
    const seen = [0, 100_000].map((far) => {
      const at: XYZ = [axis[0] * far, axis[1] * far, axis[2] * far]
      const world = open([sensor('arm', wall([[10, 0], [90, 0]], 5, -300, 300), { motion: { is: 'turn', at, axis } })]) // prettier-ignore
      const [placed] = (world as RunningWorld)['solidList'].sensors
      const gap = placed!.gap.bind(placed)
      let looks = 0
      placed!.gap = (point, q) => (looks++, gap(point, q))
      world.add(state([50, 30, 20], [0, -1.5, 0]))
      const events = crossed(world, 12, () => world.aim('arm', world.moved('arm') + 1))
      return { events, looks }
    })
    const [close, far] = seen
    assert.equal(close!.events.length, 2)
    assert.ok(far!.looks <= close!.looks + 2 && close!.looks < 100, `${close!.looks} and ${far!.looks} looks`)
    // Straight up, not one digit changes. In another direction, a place so far away has fewer digits for the same point.
    if (axis[2] === 1) assert.deepEqual(far!.events, close!.events)
    else far!.events.forEach(({ after }, i) => assert.ok(Math.abs(after - close!.events[i]!.after) < 1e-8))
  }
})
